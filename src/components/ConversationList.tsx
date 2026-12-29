import { useMemo } from 'react';
import { useForgeStore } from '../store/useForgeStore';

export function ConversationList() {
  const conversations = useForgeStore((s) => s.conversations);
  const activeConversationId = useForgeStore((s) => s.activeConversationId);
  const view = useForgeStore((s) => s.view);
  const filterQuery = useForgeStore((s) => s.filterQuery);
  const statusFilter = useForgeStore((s) => s.statusFilter);
  const selectConversation = useForgeStore((s) => s.selectConversation);

  const filtered = useMemo(() => {
    const query = filterQuery.trim().toLowerCase();
    return conversations.filter((conv) => {
      if (statusFilter !== 'all' && conv.status !== statusFilter) return false;
      if (!query) return true;
      const matchesTitle = conv.title.toLowerCase().includes(query);
      const matchesRepo = (conv.repository ?? '').toLowerCase().includes(query);
      return matchesTitle || matchesRepo;
    });
  }, [conversations, filterQuery, statusFilter]);

  if (filtered.length === 0) {
    return <div className="conversation-empty">No conversations found</div>;
  }

  return (
    <div className="conversation-list" role="list" aria-label="Conversations">
      {filtered.map((conv) => {
        const isActive = view === 'run' && conv.id === activeConversationId;
        return (
          <button
            key={conv.id}
            type="button"
            role="listitem"
            className={`conversation-row ${isActive ? 'active' : ''}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => selectConversation(conv.id)}
            title={conv.title}
          >
            <span
              className={`status-dot ${conv.status}`}
              aria-label={`Status: ${conv.status}`}
            />
            <span className="conversation-row-title">{conv.title}</span>
          </button>
        );
      })}
    </div>
  );
}
