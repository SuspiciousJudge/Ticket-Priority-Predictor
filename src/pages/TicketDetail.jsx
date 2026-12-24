import { useState, useEffect } from 'react';
import { Link, useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { motion, AnimatePresence } from 'framer-motion';
import { ArrowLeft, Edit, Trash2, Clock, Calendar, User, Send, Save, X, Loader2, MessageSquare, AlertTriangle, GitBranch, Search, Layers, Sparkles, Bot, Siren, FileWarning } from 'lucide-react';
import Card from '../components/common/Card';
import Badge from '../components/common/Badge';
import Button from '../components/common/Button';
import Modal from '../components/common/Modal';
import LoadingSkeleton from '../components/common/LoadingSkeleton';
import EmotionalArc from '../components/ticket/EmotionalArc';
import GitBridgePanel from '../components/ticket/GitBridgePanel';
import ArchaeologyPanel from '../components/ticket/ArchaeologyPanel';
import SlaDominoPanel from '../components/ticket/SlaDominoPanel';
import TimeboxControl from '../components/ticket/TimeboxControl';
import PingButton from '../components/ticket/PingButton';
import { ticketsAPI, aiAPI, peerReviewAPI } from '../services/api';
import { formatDate, formatRelativeTime, cn } from '../lib/utils';
import toast from 'react-hot-toast';
import ContributionBar from '../components/common/ContributionBar';

const toolMap = [
    { key: 'jira', label: 'Jira', href: 'https://jira.company.example', keywords: ['jira', 'bug', 'sprint', 'story'] },
    { key: 'codebase', label: 'Codebase', href: '/knowledge-base', keywords: ['login', 'auth', 'codebase', 'repository'] },
    { key: 'knowledge', label: 'Knowledge Base', href: '/knowledge-base', keywords: ['docs', 'how to', 'runbook', 'faq'] },
    { key: 'support', label: 'Help & Support', href: '/help', keywords: ['support', 'helpdesk', 'escalation'] },
];

const priorities = ['Critical', 'High', 'Medium', 'Low'];
const statuses = ['Open', 'In Progress', 'Resolved', 'Closed'];

function PeerReviewGate({ ticket, ticketId }) {
    const qc = useQueryClient();
    const review = ticket?.peerReview;

    const requestMutation = useMutation({
        mutationFn: () => peerReviewAPI.request(ticketId),
        onSuccess: () => qc.invalidateQueries(['ticket', ticketId]),
    });

    const verdictColors = { yes: 'text-green-600', partially: 'text-amber-500', no: 'text-red-500' };

    if (!['Resolved', 'Closed'].includes(ticket?.status) && (!review || review.status === 'none')) {
        return (
            <Card className="p-5">
                <div className="flex items-center justify-between">
                    <div>
                        <p className="text-sm font-semibold text-gray-900 dark:text-white">Peer Review Gate</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400 mt-0.5">Request a random teammate to verify this resolution before closing.</p>
                    </div>
                    <button
                        onClick={() => requestMutation.mutate()}
                        disabled={requestMutation.isPending}
                        className="px-4 py-1.5 rounded-lg bg-gray-100 dark:bg-dark-border text-gray-700 dark:text-gray-300 text-sm font-medium hover:bg-gray-200 dark:hover:bg-gray-700 disabled:opacity-50 transition-colors"
                    >
                        {requestMutation.isPending ? 'Requestingâ€¦' : 'Request Review'}
                    </button>
                </div>
            </Card>
        );
    }

    if (review?.status === 'pending') {
        return (
            <Card className="p-5">
                <p className="text-sm font-semibold text-gray-900 dark:text-white mb-1">Peer Review Pending</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">Awaiting review from <span className="font-medium text-gray-700 dark:text-gray-300">{review.reviewedBy?.name || 'a teammate'}</span>.</p>
            </Card>
        );
    }

    if (review?.status === 'reviewed') {
        return (
            <Card className="p-5">
                <div className="flex items-start gap-3">
                    <div className="flex-1">
                        <p className="text-sm font-semibold text-gray-900 dark:text-white mb-0.5">Peer Review Complete</p>
                        <p className="text-xs text-gray-500 dark:text-gray-400">
                            Reviewed by <span className="font-medium text-gray-700 dark:text-gray-300">{review.reviewedBy?.name}</span>
                            {review.reviewedAt && ` Â· ${new Date(review.reviewedAt).toLocaleDateString()}`}
                        </p>
                        {review.note && <p className="text-xs text-gray-600 dark:text-gray-400 mt-2 italic">"{review.note}"</p>}
                    </div>
                    <span className={`text-sm font-bold uppercase tracking-wide ${verdictColors[review.verdict] || 'text-gray-500'}`}>
                        {review.verdict === 'yes' ? 'âœ“ Approved' : review.verdict === 'partially' ? '~ Partial' : 'âœ— Rejected'}
                    </span>
                </div>
            </Card>
        );
    }

    return null;
}

export default function TicketDetail() {
    const { id } = useParams();
    const navigate = useNavigate();
    const queryClient = useQueryClient();

    const [deleteModalOpen, setDeleteModalOpen] = useState(false);
    const [editing, setEditing] = useState(false);
    const [editForm, setEditForm] = useState({});
    const [commentText, setCommentText] = useState('');
    const [replyTone, setReplyTone] = useState('professional');
    const [replyLength, setReplyLength] = useState('standard');
    const [feedbackSubmitted, setFeedbackSubmitted] = useState(false);
    const [undoPayload, setUndoPayload] = useState(null);
    const [offlineDraftSaved, setOfflineDraftSaved] = useState(false);
    const [explainOpen, setExplainOpen] = useState(false);
    const [explainData, setExplainData] = useState(null);
    const [explainLoading, setExplainLoading] = useState(false);
    const [warRoomChecklist, setWarRoomChecklist] = useState({
        incidentCommander: false,
        stakeholderUpdate: false,
        mitigationStarted: false,
        postmortemPlanned: false,
    });

    // Fetch ticket from API
    const { data: ticketRes, isLoading, isError, error } = useQuery({
        queryKey: ['ticket', id],
        queryFn: () => ticketsAPI.getById(id).then(res => res.data.data),
        enabled: !!id,
        retry: 1,
    });

    const { data: similarTickets = [], isLoading: similarLoading } = useQuery({
        queryKey: ['ticket-similar', id],
        queryFn: () => ticketsAPI.getSimilar(id).then((res) => res.data.data || []),
        enabled: !!id,
        retry: 1,
    });

    const ticket = ticketRes;

    // Delete mutation
    const deleteMutation = useMutation({
        mutationFn: () => ticketsAPI.delete(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ['tickets'] });
            queryClient.invalidateQueries({ queryKey: ['stats'] });
            toast.success('Ticket deleted');
            navigate('/tickets');
        },
        onError: () => toast.error('Failed to delete ticket'),
    });

    // Update mutation (for status/priority/assignee changes)
    const updateMutation = useMutation({
        mutationFn: (data) => ticketsAPI.update(id, data),
        onSuccess: (res, variables) => {
            queryClient.setQueryData(['ticket', id], res.data.data);
            queryClient.invalidateQueries({ queryKey: ['tickets'] });
            queryClient.invalidateQueries({ queryKey: ['stats'] });
            toast.success('Ticket updated');
            setEditing(false);
            setUndoPayload({ previous: variables, ticketId: id });
        },
        onError: () => toast.error('Failed to update ticket'),
    });

    // Add comment mutation
    const commentMutation = useMutation({
        mutationFn: (text) => ticketsAPI.addComment(id, { text }),
        onSuccess: (res) => {
            queryClient.setQueryData(['ticket', id], res.data.data);
            setCommentText('');
            toast.success('Comment added');
        },
        onError: () => toast.error('Failed to add comment'),
    });

    const draftReplyMutation = useMutation({
        mutationFn: () => aiAPI.draftReply(ticket?.title, ticket?.description, replyTone, replyLength),
        onSuccess: (res) => {
            const draft = res?.data?.data?.draft;
            if (draft) {
                setCommentText(draft);
                toast.success('Draft reply generated');
            }
        },
        onError: () => toast.error('Failed to generate draft reply'),
    });

    const toolShortcuts = ticket
        ? toolMap.filter((tool) => {
            const source = `${ticket.title || ''} ${ticket.description || ''}`.toLowerCase();
            return tool.keywords.some((keyword) => source.includes(keyword));
        })
        : [];

    const handleStartEdit = () => {
        setEditForm({ priority: ticket.priority, status: ticket.status, priorityChangeReason: '' });
        setEditing(true);
    };

    const handleSaveEdit = () => {
        setUndoPayload({
            revert: { priority: ticket.priority, status: ticket.status },
            label: 'Undo last update',
        });
        updateMutation.mutate(editForm);
    };

    const handleUndo = () => {
        if (!undoPayload) return;
        updateMutation.mutate({
            ...undoPayload.revert,
            priorityChangeReason: 'Undo last ticket update',
        });
        setUndoPayload(null);
    };

    const handleDelete = () => {
        deleteMutation.mutate();
        setDeleteModalOpen(false);
    };

    const handleAddComment = (e) => {
        e.preventDefault();
        if (!commentText.trim()) return;
        commentMutation.mutate(commentText.trim());
    };

    useEffect(() => {
        const draftKey = `ticket-draft-${id}`;
        const saved = localStorage.getItem(draftKey);
        if (saved && !commentText) {
            setCommentText(saved);
            setOfflineDraftSaved(true);
        }
        setFeedbackSubmitted(false);
        setUndoPayload(null);

        const onOnline = () => {
            const pending = localStorage.getItem(draftKey);
            if (pending && pending.trim() && navigator.onLine && !commentMutation.isLoading) {
                commentMutation.mutate(pending.trim());
            }
        };

        window.addEventListener('online', onOnline);
        return () => window.removeEventListener('online', onOnline);
    }, [id, commentMutation, commentText]);

    useEffect(() => {
        const draftKey = `ticket-draft-${id}`;
        if (commentText.trim()) {
            localStorage.setItem(draftKey, commentText);
            setOfflineDraftSaved(true);
        } else {
            localStorage.removeItem(draftKey);
            setOfflineDraftSaved(false);
        }
    }, [commentText, id]);

    // Loading state
    if (isLoading) {
        return (
            <div className="space-y-6">
                <div className="flex items-center space-x-4">
                    <button onClick={() => navigate('/tickets')} className="p-2 hover:bg-gray-100 dark:hover:bg-dark-border rounded-lg transition-colors">
                        <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                    </button>
                    <div className="flex-1">
                        <LoadingSkeleton variant="title" className="mb-2" />
                        <LoadingSkeleton variant="text" className="w-1/3" />
                    </div>
                </div>
                <Card className="p-6"><LoadingSkeleton count={4} /></Card>
            </div>
        );
    }

    // Error / Not Found
    if (isError || !ticket) {
        return (
            <div className="text-center py-12">
                <AlertTriangle className="w-12 h-12 text-amber-500 mx-auto mb-4" />
                <h2 className="text-2xl font-bold text-gray-900 dark:text-white mb-2">
                    {error?.status === 404 ? 'Ticket Not Found' : 'Error Loading Ticket'}
                </h2>
                <p className="text-gray-600 dark:text-gray-400 mb-6">
                    {error?.status === 404 ? "The ticket you're looking for doesn't exist." : 'Something went wrong. Please try again.'}
                </p>
                <Button onClick={() => navigate('/tickets')}>Back to Tickets</Button>
            </div>
        );
    }

    const assigneeName = ticket.assignee?.name || 'Unassigned';
    const assigneeInitials = assigneeName !== 'Unassigned' ? assigneeName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : '?';
    const reporterName = ticket.createdBy?.name || 'Unknown';
    const reporterInitials = reporterName !== 'Unknown' ? reporterName.split(' ').map(n => n[0]).join('').substring(0, 2).toUpperCase() : '?';
    const escalationAdvice = ticket.escalationAdvice || { shouldEscalate: false, level: 'Standard', reason: 'No escalation signal detected.' };
    const playbook = ticket.playbook || [];

    const rootCauseTimeline = [
        { type: 'created', label: 'Ticket Created', by: reporterName, at: ticket.createdAt },
        ...((ticket.statusHistory || []).map((h) => ({
            type: 'status',
            label: `Status changed ${h.from || 'Unknown'} -> ${h.to || 'Unknown'}`,
            by: h.changedBy?.name || 'System',
            at: h.changedAt,
        }))),
        ...((ticket.priorityOverrideAudit || []).map((h) => ({
            type: 'override',
            label: `Priority override ${h.from || 'Unknown'} -> ${h.to || 'Unknown'}`,
            by: h.overriddenBy?.name || 'System',
            at: h.overriddenAt,
            reason: h.reason,
        }))),
    ]
        .filter((x) => x.at)
        .sort((a, b) => new Date(a.at) - new Date(b.at));

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex items-center space-x-4">
                <button onClick={() => navigate('/tickets')} className="p-2 hover:bg-gray-100 dark:hover:bg-dark-border rounded-lg transition-colors">
                    <ArrowLeft className="w-5 h-5 text-gray-600 dark:text-gray-400" />
                </button>
                <div className="flex-1">
                    <div className="flex items-center space-x-3 mb-2">
                        <h1 className="text-2xl font-bold text-gray-900 dark:text-white">
                            {ticket.ticketId ? `#${ticket.ticketId}` : `Ticket`}
                        </h1>
                        <Badge type="status" value={ticket.status}>{ticket.status}</Badge>
                    </div>
                    <p className="text-gray-600 dark:text-gray-400">Created {formatRelativeTime(ticket.createdAt)}</p>
                </div>
                <div className="flex items-center space-x-2">
                    {editing ? (
                        <>
                            <Button variant="ghost" icon={X} onClick={() => setEditing(false)}>Cancel</Button>
                            <Button icon={updateMutation.isPending ? undefined : Save} loading={updateMutation.isPending} onClick={handleSaveEdit}>
                                {updateMutation.isPending ? 'Savingâ€¦' : 'Save'}
                            </Button>
                        </>
                    ) : (
                        <>
                            <PingButton ticketId={ticket._id} />
                            <Button variant="outline" icon={Edit} onClick={handleStartEdit}>Edit</Button>
                            <Button variant="danger" icon={Trash2} onClick={() => setDeleteModalOpen(true)}>Delete</Button>
                        </>
                    )}
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                {/* Main Content */}
                <div className="lg:col-span-2 space-y-6">
                    <Card className="p-6">
                        <h2 className="text-xl font-bold text-gray-900 dark:text-white mb-4">{ticket.title}</h2>
                        <p className="text-gray-700 dark:text-gray-300 mb-4 whitespace-pre-wrap">{ticket.description}</p>
                        {/* Customer emotional arc */}
                        <EmotionalArc comments={ticket.comments || []} description={ticket.description} />
                        <div className="grid grid-cols-2 gap-4 pt-6 border-t border-gray-200 dark:border-dark-border">
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-1 block">Category</label>
                                <p className="text-sm text-gray-900 dark:text-white font-medium">{ticket.category || 'N/A'}</p>
                            </div>
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-1 block">Customer Tier</label>
                                <p className="text-sm text-gray-900 dark:text-white font-medium">{ticket.customerTier || 'N/A'}</p>
                            </div>
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-1 block">Customer Impact Score</label>
                                <p className="text-sm text-gray-900 dark:text-white font-medium">{ticket.impactScore ?? 0}/100</p>
                            </div>
                            {ticket.tags?.length > 0 && (
                                <div className="col-span-2">
                                    <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 block">Tags</label>
                                    <div className="flex flex-wrap gap-2">
                                        {ticket.tags.map(tag => (
                                            <span key={tag} className="px-2.5 py-1 text-xs font-medium bg-primary-50 text-primary-700 dark:bg-primary-900/30 dark:text-primary-300 rounded-full">{tag}</span>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </div>
                    </Card>

                    {/* Similar Tickets */}
                    <Card className="p-6">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center space-x-2">
                            <Sparkles className="w-5 h-5 text-primary-600" />
                            <span>Similar Tickets</span>
                        </h3>

                        {similarLoading ? (
                            <LoadingSkeleton count={3} />
                        ) : similarTickets.length > 0 ? (
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                {similarTickets.map((item) => (
                                    <button
                                        key={item._id || item.ticketId}
                                        onClick={() => item._id && navigate(`/tickets/${item._id}`)}
                                        className="text-left p-4 rounded-xl border border-gray-200 dark:border-dark-border hover:border-primary-400 hover:bg-primary-50/40 dark:hover:bg-primary-900/20 transition-all"
                                    >
                                        <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0">
                                                <p className="text-xs text-gray-500 mb-1">#{item.ticketId || item._id}</p>
                                                <p className="text-sm font-semibold text-gray-900 dark:text-white line-clamp-2">{item.title}</p>
                                            </div>
                                            <span className="text-xs font-bold text-primary-700 bg-primary-100 dark:bg-primary-900/30 dark:text-primary-300 px-2 py-1 rounded-full whitespace-nowrap">
                                                {item.similarityPercent}%
                                            </span>
                                        </div>
                                        <div className="mt-3 flex items-center justify-between">
                                            <Badge type="priority" value={item.priority}>{item.priority}</Badge>
                                            <Badge type="status" value={item.status}>{item.status}</Badge>
                                        </div>
                                        {item.likelyFix && (
                                            <p className="text-xs text-gray-600 dark:text-gray-300 mt-2 line-clamp-2">
                                                Likely fix: {item.likelyFix}
                                            </p>
                                        )}
                                    </button>
                                ))}
                            </div>
                        ) : (
                            <p className="text-sm text-gray-500">No similar tickets found.</p>
                        )}
                    </Card>

                    {/* Root Cause Timeline */}
                    <Card className="p-6">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Root Cause Timeline</h3>
                        {rootCauseTimeline.length === 0 ? (
                            <p className="text-sm text-gray-500">No timeline events yet.</p>
                        ) : (
                            <div className="space-y-3">
                                {rootCauseTimeline.map((item, idx) => (
                                    <div key={`${item.type}-${idx}`} className="p-3 rounded-lg border border-gray-200 dark:border-dark-border">
                                        <div className="flex items-center justify-between">
                                            <p className="text-sm font-semibold text-gray-900 dark:text-white">{item.label}</p>
                                            <span className="text-xs text-gray-500">{formatRelativeTime(item.at)}</span>
                                        </div>
                                        <p className="text-xs text-gray-600 dark:text-gray-400 mt-1">By {item.by || 'System'}</p>
                                        {item.reason && <p className="text-xs text-gray-700 dark:text-gray-300 mt-1">Reason: {item.reason}</p>}
                                    </div>
                                ))}
                            </div>
                        )}
                    </Card>

                    {/* Git Bridge â€” linked commits + CI status */}
                    <GitBridgePanel ticket={ticket} />

                    {/* Ticket Archaeology â€” longitudinal history */}
                    <ArchaeologyPanel ticketId={ticket._id} />

                    {/* SLA Domino â€” predictive capacity impact */}
                    <SlaDominoPanel ticketId={ticket._id} />

                    {/* Time-boxing control */}
                    <TimeboxControl ticket={ticket} ticketId={ticket._id} />

                    {/* Peer Review gate */}
                    <PeerReviewGate ticket={ticket} ticketId={ticket._id} />

                    {/* Comments Section */}
                    <Card className="p-6">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center space-x-2">
                            <MessageSquare className="w-5 h-5" />
                            <span>Comments ({ticket.comments?.length || 0})</span>
                        </h3>

                        {ticket.comments?.length > 0 ? (
                            <div className="space-y-4 mb-6">
                                {ticket.comments.map((comment, i) => (
                                    <motion.div key={comment._id || i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.05 }}
                                        className="flex space-x-3 p-4 bg-gray-50 dark:bg-dark-border/30 rounded-xl">
                                        <div className="w-8 h-8 bg-sky-600 rounded-full flex items-center justify-center text-white text-xs font-bold flex-shrink-0">
                                            {comment.author?.name ? comment.author.name[0].toUpperCase() : 'U'}
                                        </div>
                                        <div className="flex-1 min-w-0">
                                            <div className="flex items-center space-x-2 mb-1">
                                                <span className="text-sm font-medium text-gray-900 dark:text-white">{comment.author?.name || 'You'}</span>
                                                <span className="text-xs text-gray-500">{formatRelativeTime(comment.createdAt)}</span>
                                            </div>
                                            <p className="text-sm text-gray-700 dark:text-gray-300">{comment.text}</p>
                                        </div>
                                    </motion.div>
                                ))}
                            </div>
                        ) : (
                            <p className="text-gray-500 text-sm text-center py-4 mb-4">No comments yet</p>
                        )}

                        {/* Add Comment Form */}
                        <div className="flex flex-col gap-3 mb-3 sm:flex-row sm:items-center sm:justify-between">
                            <div className="flex flex-wrap items-center gap-2">
                                <select
                                    value={replyTone}
                                    onChange={(e) => setReplyTone(e.target.value)}
                                    className="px-2.5 py-1.5 border border-gray-300 dark:border-dark-border rounded-lg bg-white dark:bg-dark-bg text-xs"
                                >
                                    <option value="professional">Professional</option>
                                    <option value="concise">Concise</option>
                                    <option value="reassuring">Reassuring</option>
                                </select>
                                <select
                                    value={replyLength}
                                    onChange={(e) => setReplyLength(e.target.value)}
                                    className="px-2.5 py-1.5 border border-gray-300 dark:border-dark-border rounded-lg bg-white dark:bg-dark-bg text-xs"
                                >
                                    <option value="brief">Brief</option>
                                    <option value="standard">Standard</option>
                                    <option value="detailed">Detailed</option>
                                </select>
                            </div>
                            <Button
                                variant="outline"
                                size="sm"
                                icon={draftReplyMutation.isPending ? undefined : Bot}
                                loading={draftReplyMutation.isPending}
                                onClick={() => draftReplyMutation.mutate()}
                            >
                                Draft Reply
                            </Button>
                        </div>

                        <form onSubmit={handleAddComment} className="flex flex-col gap-3">
                            <textarea
                                value={commentText}
                                onChange={(e) => setCommentText(e.target.value)}
                                placeholder="Add a comment..."
                                rows={3}
                                className="w-full px-4 py-3 border border-gray-300 dark:border-dark-border rounded-xl bg-white dark:bg-dark-bg text-gray-900 dark:text-white placeholder-gray-400 resize-none focus:ring-2 focus:ring-primary-500 focus:border-transparent outline-none transition-all text-sm"
                            />
                            <div className="flex items-center justify-between gap-3">
                                <p className="text-xs text-gray-500">{offlineDraftSaved ? 'Draft saved locally. It will sync when you are back online.' : 'Live comment draft saved automatically.'}</p>
                                <Button type="submit" icon={commentMutation.isPending ? undefined : Send} loading={commentMutation.isPending} disabled={!commentText.trim()}>
                                    {commentMutation.isPending ? '' : 'Send'}
                                </Button>
                            </div>
                        </form>
                    </Card>
                </div>

                {/* Sidebar */}
                <div className="space-y-6">
                    <Card className={cn('p-6 border', escalationAdvice.shouldEscalate ? 'border-danger-300 bg-danger-50/60 dark:bg-danger-900/10' : 'border-success-300 bg-success-50/60 dark:bg-success-900/10')}>
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-3 flex items-center space-x-2">
                            <Siren className={cn('w-5 h-5', escalationAdvice.shouldEscalate ? 'text-danger-600' : 'text-success-600')} />
                            <span>Escalation Assistant</span>
                        </h3>
                        <p className="text-sm font-medium text-gray-900 dark:text-white">{escalationAdvice.level}</p>
                        <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">{escalationAdvice.reason}</p>
                    </Card>

                    {(ticket.priority === 'Critical' || escalationAdvice.shouldEscalate) && (
                        <Card className="p-6">
                            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4 flex items-center space-x-2">
                                <FileWarning className="w-5 h-5 text-danger-600" />
                                <span>Incident War Room</span>
                            </h3>
                            <div className="space-y-2">
                                {[
                                    ['incidentCommander', 'Incident commander assigned'],
                                    ['stakeholderUpdate', 'Stakeholder communication sent'],
                                    ['mitigationStarted', 'Mitigation started'],
                                    ['postmortemPlanned', 'Postmortem planned'],
                                ].map(([key, label]) => (
                                    <label key={key} className="flex items-center space-x-2 text-sm text-gray-700 dark:text-gray-300">
                                        <input
                                            type="checkbox"
                                            checked={Boolean(warRoomChecklist[key])}
                                            onChange={(e) => setWarRoomChecklist((prev) => ({ ...prev, [key]: e.target.checked }))}
                                        />
                                        <span>{label}</span>
                                    </label>
                                ))}
                            </div>
                        </Card>
                    )}

                    <Card className="p-6">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Change & Feedback History</h3>
                        <div className="space-y-3">
                            {ticket.priorityOverrideAudit?.length > 0 ? ticket.priorityOverrideAudit.slice(-3).map((entry, idx) => (
                                <div key={idx} className="rounded-lg border border-gray-200 dark:border-dark-border p-3 bg-white dark:bg-dark-surface">
                                    <p className="text-sm font-semibold text-gray-900 dark:text-white">Priority changed from {entry.from} to {entry.to}</p>
                                    <p className="text-xs text-gray-500 dark:text-gray-400">Reason: {entry.reason || 'Manual override'}</p>
                                </div>
                            )) : (
                                <p className="text-sm text-gray-500">No priority override history yet.</p>
                            )}
                            {ticket.modelFeedback?.length > 0 ? ticket.modelFeedback.slice(-2).map((feedback, idx) => (
                                <div key={`fb-${idx}`} className="rounded-lg border border-gray-200 dark:border-dark-border p-3 bg-white dark:bg-dark-surface">
                                    <p className="text-sm font-semibold text-gray-900 dark:text-white">Prediction was {feedback.correct ? 'accurate' : 'incorrect'}</p>
                                    {feedback.comment && <p className="text-xs text-gray-500 dark:text-gray-400">Comment: {feedback.comment}</p>}
                                </div>
                            )) : (
                                <p className="text-sm text-gray-500">No model feedback captured yet.</p>
                            )}
                        </div>
                    </Card>

                    <Card className="p-6">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Resolution Playbook</h3>
                        <ol className="space-y-2 list-decimal pl-5 text-sm text-gray-700 dark:text-gray-300">
                            {playbook.map((step, idx) => (
                                <li key={`${idx}-${step}`}>{step}</li>
                            ))}
                        </ol>
                    </Card>

                    <Card className="p-6">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Details</h3>
                        <div className="space-y-4">
                            {/* Priority â€” editable */}
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 block">Priority</label>
                                {editing ? (
                                    <div className="space-y-2">
                                        <select value={editForm.priority} onChange={(e) => setEditForm({ ...editForm, priority: e.target.value })}
                                            className="w-full px-3 py-2 border border-gray-300 dark:border-dark-border rounded-lg bg-white dark:bg-dark-bg text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-primary-500 outline-none">
                                            {priorities.map(p => <option key={p} value={p}>{p}</option>)}
                                        </select>
                                        {editForm.priority !== ticket.priority && (
                                            <input
                                                value={editForm.priorityChangeReason || ''}
                                                onChange={(e) => setEditForm({ ...editForm, priorityChangeReason: e.target.value })}
                                                placeholder="Reason for override"
                                                className="w-full px-3 py-2 border border-gray-300 dark:border-dark-border rounded-lg bg-white dark:bg-dark-bg text-gray-900 dark:text-white text-xs"
                                            />
                                        )}
                                    </div>
                                ) : (
                                    <Badge type="priority" value={ticket.priority} className="text-sm py-1.5">{ticket.priority}</Badge>
                                )}
                            </div>

                            {/* Status â€” editable */}
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 block">Status</label>
                                {editing ? (
                                    <select value={editForm.status} onChange={(e) => setEditForm({ ...editForm, status: e.target.value })}
                                        className="w-full px-3 py-2 border border-gray-300 dark:border-dark-border rounded-lg bg-white dark:bg-dark-bg text-gray-900 dark:text-white text-sm focus:ring-2 focus:ring-primary-500 outline-none">
                                        {statuses.map(s => <option key={s} value={s}>{s}</option>)}
                                    </select>
                                ) : (
                                    <Badge type="status" value={ticket.status} className="text-sm py-1.5">{ticket.status}</Badge>
                                )}
                            </div>

                            {/* Assignee */}
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 block">Assignee</label>
                                <div className="flex items-center space-x-3">
                                    <div className="w-10 h-10 bg-indigo-600 rounded-full flex items-center justify-center text-white font-semibold">
                                        {assigneeInitials}
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-gray-900 dark:text-white">{assigneeName}</p>
                                        {ticket.assignee?.email && <p className="text-xs text-gray-500 dark:text-gray-400">{ticket.assignee.email}</p>}
                                    </div>
                                </div>
                            </div>

                            {/* Reporter */}
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 block">Reporter</label>
                                <div className="flex items-center space-x-3">
                                    <div className="w-10 h-10 bg-sky-600 rounded-full flex items-center justify-center text-white font-semibold">
                                        {reporterInitials}
                                    </div>
                                    <div>
                                        <p className="text-sm font-medium text-gray-900 dark:text-white">{reporterName}</p>
                                        {ticket.createdBy?.email && <p className="text-xs text-gray-500 dark:text-gray-400">{ticket.createdBy.email}</p>}
                                    </div>
                                </div>
                            </div>

                            {/* Created */}
                            <div>
                                <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 flex items-center space-x-1">
                                    <Calendar className="w-4 h-4" /><span>Created</span>
                                </label>
                                <p className="text-sm text-gray-900 dark:text-white">{formatDate(ticket.createdAt)}</p>
                            </div>
                        </div>
                    </Card>

                    <Card className="p-6">
                        <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">Tool Shortcuts</h3>
                        <p className="text-sm text-gray-600 dark:text-gray-400 mb-3">Open the tools most likely needed for this ticket.</p>
                        <div className="space-y-2">
                            {(toolShortcuts.length > 0 ? toolShortcuts : toolMap).map((tool) => (
                                tool.href.startsWith('http') ? (
                                    <a key={tool.key} href={tool.href} target="_blank" rel="noreferrer" className="block rounded-lg border bg-white dark:bg-dark-bg px-3 py-2 text-sm font-medium text-gray-900 dark:text-white hover:border-primary-300">
                                        {tool.label}
                                    </a>
                                ) : (
                                    <Link key={tool.key} to={tool.href} className="block rounded-lg border bg-white dark:bg-dark-bg px-3 py-2 text-sm font-medium text-gray-900 dark:text-white hover:border-primary-300">
                                        {tool.label}
                                    </Link>
                                )
                            ))}
                        </div>
                    </Card>

                    {/* AI Predictions */}
                    {ticket.aiPredictions && (
                        <Card className="p-6 bg-gradient-to-br from-primary-50 to-purple-50 dark:from-dark-surface dark:to-dark-border border-primary-200">
                            <h3 className="text-lg font-bold text-gray-900 dark:text-white mb-4">AI Predictions</h3>
                            <div className="space-y-4">
                                <div>
                                    <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 block">Priority Confidence</label>
                                    <div className="flex items-center space-x-2">
                                        <div className="flex-1 h-2 bg-gray-200 dark:bg-dark-border rounded-full overflow-hidden">
                                            <div className="h-full bg-emerald-600 rounded-full transition-all" style={{ width: `${ticket.aiPredictions.confidence || 0}%` }} />
                                        </div>
                                        <span className="text-sm font-bold text-primary-600">{ticket.aiPredictions.confidence || 0}%</span>
                                    </div>
                                </div>
                                {ticket.aiPredictions.reasoning && (
                                    <div>
                                        <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-1 block">Reasoning</label>
                                        <p className="text-sm text-gray-700 dark:text-gray-300">{ticket.aiPredictions.reasoning}</p>
                                    </div>
                                )}
                                <div>
                                    <label className="text-sm font-medium text-gray-600 dark:text-gray-400 mb-2 block">Predicted Priority</label>
                                    <Badge type="priority" value={ticket.aiPredictions.predictedPriority}>{ticket.aiPredictions.predictedPriority}</Badge>
                                </div>
                                <div className="space-y-3">
                                    <div className="flex flex-wrap gap-2">
                                        <Button size="sm" variant="outline" onClick={async () => {
                                            try {
                                                setExplainLoading(true);
                                                const res = await aiAPI.explain(ticket.title, ticket.description, ticket.customerTier);
                                                setExplainData(res.data.data);
                                                setExplainOpen(true);
                                            } catch (e) {
                                                console.error('Explain fetch failed', e);
                                                toast.error('Failed to fetch explanation');
                                            } finally {
                                                setExplainLoading(false);
                                            }
                                        }} loading={explainLoading}>
                                            Explain
                                        </Button>
                                        <Button size="sm" variant="outline" onClick={() => {
                                            updateMutation.mutate({ priority: 'Critical', priorityChangeReason: 'One-click escalation' });
                                            setUndoPayload({ revert: { priority: ticket.priority, status: ticket.status }, label: 'Undo escalation' });
                                        }}>
                                            Escalate Now
                                        </Button>
                                    </div>
                                    <div className="flex flex-wrap gap-2">
                                        <Button size="sm" variant={feedbackSubmitted ? 'ghost' : 'outline'} onClick={async () => {
                                            try {
                                                await ticketsAPI.submitFeedback(id, { correct: true, comment: 'Prediction was accurate' });
                                                setFeedbackSubmitted(true);
                                                toast.success('Feedback recorded');
                                            } catch {
                                                toast.error('Unable to submit feedback');
                                            }
                                        }} disabled={feedbackSubmitted}>
                                            Prediction was correct
                                        </Button>
                                        <Button size="sm" variant={feedbackSubmitted ? 'ghost' : 'outline'} onClick={async () => {
                                            try {
                                                await ticketsAPI.submitFeedback(id, { correct: false, comment: 'Prediction was incorrect' });
                                                setFeedbackSubmitted(true);
                                                toast.success('Feedback recorded');
                                            } catch {
                                                toast.error('Unable to submit feedback');
                                            }
                                        }} disabled={feedbackSubmitted}>
                                            Prediction was wrong
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        </Card>
                    )}
                </div>
            </div>

            {/* Delete Confirmation Modal */}
            <Modal isOpen={deleteModalOpen} onClose={() => setDeleteModalOpen(false)} title="Delete Ticket" size="sm">
                <div className="space-y-4">
                    <div className="flex items-start space-x-3">
                        <div className="w-10 h-10 bg-danger-100 rounded-full flex items-center justify-center flex-shrink-0">
                            <AlertTriangle className="w-5 h-5 text-danger-600" />
                        </div>
                        <div>
                            <p className="text-sm text-gray-900 dark:text-white font-medium">Are you sure you want to delete this ticket?</p>
                            <p className="text-sm text-gray-500 mt-1">This action cannot be undone. The ticket and all its comments will be permanently removed.</p>
                        </div>
                    </div>
                    <div className="flex justify-end space-x-3 pt-4 border-t border-gray-200 dark:border-dark-border">
                        <Button variant="ghost" onClick={() => setDeleteModalOpen(false)}>Cancel</Button>
                        <Button variant="danger" onClick={handleDelete} loading={deleteMutation.isPending}>
                            {deleteMutation.isPending ? 'Deleting...' : 'Delete Ticket'}
                        </Button>
                    </div>
                </div>
            </Modal>
            {/* Explainability Modal */}
            <Modal isOpen={explainOpen} onClose={() => setExplainOpen(false)} title="Priority Explanation" size="md">
                <div className="space-y-4">
                    {explainData ? (
                        <div>
                            <div className="rounded-2xl border border-gray-200 dark:border-dark-border bg-white dark:bg-dark-surface p-4">
                                <div className="flex items-center justify-between gap-3">
                                    <div>
                                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Predicted Priority</p>
                                        <div className="flex items-center gap-2 mt-1">
                                            <Badge type="priority" value={explainData?.heuristic?.priority || ticket.aiPredictions.predictedPriority}>{explainData?.heuristic?.priority || ticket.aiPredictions.predictedPriority}</Badge>
                                            <span className="text-sm text-gray-600 dark:text-gray-300">Confidence {ticket.aiPredictions.confidence || 0}%</span>
                                        </div>
                                    </div>
                                    <div className="text-right">
                                        <p className="text-xs uppercase tracking-wide text-gray-500 dark:text-gray-400">Signal source</p>
                                        <p className="text-sm font-semibold text-gray-900 dark:text-white mt-1">Hybrid model + heuristics</p>
                                    </div>
                                </div>
                            </div>
                            <div className="rounded-2xl border border-gray-200 dark:border-dark-border bg-gray-50 dark:bg-dark-border p-4">
                                <p className="text-sm font-semibold text-gray-900 dark:text-white mb-2">Why this priority?</p>
                                <p className="text-sm text-gray-700 dark:text-gray-300">{explainData?.heuristic?.reasoning || 'Explanation generated from model features and fallback heuristics.'}</p>
                            </div>
                            <div className="space-y-3">
                                {(explainData?.contributions && explainData.contributions.length > 0) ? (() => {
                                    const maxImp = Math.max(...explainData.contributions.map(x => Math.abs(x.importance || 0)), 1);
                                    return explainData.contributions.slice(0, 5).map((c, i) => (
                                        <div key={i} className="p-3 rounded-lg border border-gray-200 dark:border-dark-border bg-white dark:bg-dark-surface">
                                            <ContributionBar feature={c.feature} importance={c.importance} value={c.value} maxImportance={maxImp} />
                                        </div>
                                    ));
                                })() : (
                                    <p className="text-sm text-gray-500">No feature contributions available.</p>
                                )}
                            </div>
                            <div className="pt-4 border-t border-gray-200 dark:border-dark-border flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                                <div>
                                    <h4 className="text-sm font-semibold text-gray-900 dark:text-white">Heuristic Summary</h4>
                                    <p className="text-sm text-gray-700 dark:text-gray-300 mt-1">{explainData?.heuristic?.reasoning}</p>
                                </div>
                                <Button size="sm" variant="ghost" onClick={() => {
                                    try {
                                        const text = `Priority explanation for: ${ticket.title}\n\nHeuristic: ${explainData?.heuristic?.reasoning || 'N/A'}\n\nContributions:\n${(explainData?.contributions || []).map(c => `${c.feature}: importance=${c.importance}, value=${c.value}`).join('\n')}`;
                                        navigator.clipboard.writeText(text);
                                        toast.success('Explanation copied to clipboard');
                                    } catch { toast.error('Copy failed'); }
                                }}>Copy</Button>
                            </div>
                        </div>
                    ) : (
                        <p className="text-sm text-gray-500">Loading explanation...</p>
                    )}
                </div>
            </Modal>
            {undoPayload && (
                <div className="fixed bottom-6 right-6 z-50 rounded-full bg-white dark:bg-dark-surface border border-gray-200 dark:border-dark-border shadow-lg p-3 flex items-center gap-3">
                    <span className="text-sm text-gray-700 dark:text-gray-300">{undoPayload.label}</span>
                    <Button size="sm" variant="outline" onClick={handleUndo}>Undo</Button>
                </div>
            )}
        </div>
    );
}
