/**
 * Attribute-Based Access Control (ABAC)
 * Industry pattern: AWS IAM / Google Cloud IAM — policy-based authorization.
 *
 * Extends the existing RBAC (authorize.js) with fine-grained attribute checks.
 * Policies are plain JS: (user, resource) → boolean.
 * Keeps authorization logic centralized and testable.
 *
 * Usage in routes:
 *   const { checkPolicy } = require('../middleware/abac');
 *   router.put('/:id', auth, checkPolicy('ticket:update'), ticketController.update);
 */

const ENTERPRISE_TIERS = new Set(['Enterprise', 'Business']);

/**
 * Policy registry.
 * key:   "resource:action"
 * value: (user, resource?) => boolean
 *
 * resource is whatever the route attaches to req.resource (optional — set it in the route).
 */
const policies = {
  // ----- Ticket policies -----
  'ticket:view': (user, ticket) => {
    if (user.role === 'admin') return true;
    if (!ticket) return true; // list endpoint, scope handled by buildTicketScope
    const sameTeam = ticket.team && String(ticket.team) === String(user.team);
    const isAssignee = ticket.assignee && String(ticket.assignee) === String(user._id);
    const isCreator  = ticket.createdBy && String(ticket.createdBy) === String(user._id);
    return sameTeam || isAssignee || isCreator;
  },

  'ticket:update': (user, ticket) => {
    if (user.role === 'admin') return true;
    if (user.role === 'manager') {
      // Managers can update tickets in their team or ones they created
      const sameTeam = ticket?.team && String(ticket.team) === String(user.team);
      return sameTeam || String(ticket?.createdBy) === String(user._id);
    }
    // Agents can only update tickets assigned to them or created by them
    return (
      String(ticket?.assignee) === String(user._id) ||
      String(ticket?.createdBy) === String(user._id)
    );
  },

  'ticket:escalate': (user, ticket) => {
    if (['admin', 'manager'].includes(user.role)) return true;
    // Agents can escalate Enterprise/Business tier tickets
    return ENTERPRISE_TIERS.has(ticket?.customerTier);
  },

  'ticket:delete': (user) => user.role === 'admin',

  'ticket:export': (user) => ['admin', 'manager'].includes(user.role),

  // ----- Team policies -----
  'team:manage': (user) => ['admin', 'manager'].includes(user.role),

  'team:view': () => true,

  // ----- Analytics policies -----
  'analytics:view': (user) => user.role !== 'viewer' || user.role === 'viewer', // everyone
  'analytics:export': (user) => ['admin', 'manager'].includes(user.role),

  // ----- AI policies -----
  'ai:retrain': (user) => user.role === 'admin',
  'ai:explain': (user) => ['admin', 'manager'].includes(user.role),
};

/**
 * checkPolicy(policyKey) → Express middleware
 * Attaches req.abacAllowed = true/false and returns 403 if denied.
 * req.resource should be set by previous middleware if the policy needs it.
 */
function checkPolicy(policyKey) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ success: false, message: 'Not authenticated' });
    }

    const policy = policies[policyKey];
    if (!policy) {
      // No policy defined = deny by default (fail-safe)
      return res.status(403).json({ success: false, message: `No policy defined for: ${policyKey}` });
    }

    const resource = req.resource || null;
    const allowed = policy(req.user, resource);

    if (!allowed) {
      return res.status(403).json({
        success: false,
        message: 'Forbidden: insufficient permissions for this operation.',
        policy: policyKey,
      });
    }

    req.abacAllowed = true;
    return next();
  };
}

/**
 * canDo(user, policyKey, resource?) → boolean
 * Utility for use inside controllers (not middleware).
 */
function canDo(user, policyKey, resource = null) {
  const policy = policies[policyKey];
  if (!policy) return false;
  return Boolean(policy(user, resource));
}

module.exports = { checkPolicy, canDo, policies };
