import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { assistant } from '../api/endpoints.js';
import { useAuth } from '../context/AuthContext.jsx';
import { DATA_CHANGED_EVENT } from '../hooks/useAsync.js';

/*
 * "Ask Athar": the assistant chat, available on every page.
 * The conversation (messages + the small context object the server needs) is kept in sessionStorage, so it
 * survives page changes and reloads in this tab. It is cleared when a different account signs in or the user
 * logs out; a visitor who logs in keeps the conversation, so "log in to join" can continue where it stopped.
 */
const STORE = 'athar.assistant.v1';
const MAX_MESSAGES = 60;

const load = () => {
  try { return JSON.parse(sessionStorage.getItem(STORE)) || null; } catch { return null; }
};
const save = (state) => {
  try { sessionStorage.setItem(STORE, JSON.stringify(state)); } catch { /* storage full or blocked: keep it in memory */ }
};

const welcome = (user) => ({
  from: 'bot',
  text: user?.role === 'ngo'
    ? 'Hi! Ask me how your activities are doing, or which ones need more volunteers.'
    : user?.role === 'admin'
      ? 'Hi! Ask me which organisations are waiting for verification.'
      : 'Hi! Tell me what you would like to do, where, and when you are free. For example: "teaching in Giza on Saturday morning". I understand English and Arabic.',
  quickReplies: user?.role === 'ngo'
    ? [{ label: 'How are my activities doing?', send: 'How are my activities doing?' }, { label: 'Which need more volunteers?', send: 'Which activities need more volunteers?' }]
    : user?.role === 'admin'
      ? [{ label: 'Organisations to verify', send: 'Which organisations are waiting for verification?' }]
      : [{ label: 'Find something for me', send: 'Find activities for me' }, { label: 'This weekend', send: 'Anything this weekend?' }, { label: 'Online only', send: 'Online activities' }, ...(user?.role === 'volunteer' ? [{ label: 'My sign-ups', send: 'What am I signed up for?' }] : [])],
});

const freshState = (user) => ({ owner: user?.id ?? null, messages: [welcome(user)], context: undefined });

function ChatIcon() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z" />
      <path d="M8.5 11h.01M12 11h.01M15.5 11h.01" />
    </svg>
  );
}

function OpportunityCard({ card, onAction, onNavigate, user }) {
  return (
    <div className="asst-card">
      <div className="d-flex justify-content-between gap-2 align-items-start">
        <strong className="asst-card-title">{card.title}</strong>
        {card.score != null && <span className="asst-score" title="Match score out of 100">{Math.round(card.score)}</span>}
      </div>
      <div className="asst-card-meta">{card.organization}{card.verified ? ' · verified' : ''}</div>
      <div className="asst-card-meta">{card.when} · {card.mode === 'Online' ? 'Online' : card.city} · {card.cause}</div>
      <div className="asst-card-meta">
        {card.spotsLeft > 0 ? `${card.spotsLeft} of ${card.capacity} places left` : 'Full: waitlist'}
        {card.urgent && <span className="tag tag-urgent ms-2">Urgent</span>}
      </div>
      {card.reasons?.length > 0 && <ul className="asst-reasons">{card.reasons.map((r) => <li key={r}>{r}</li>)}</ul>}
      <div className="d-flex gap-2 mt-2">
        <Link className="btn btn-sm btn-outline-primary" to={`/opportunities/${card.id}`} onClick={onNavigate}>Details</Link>
        {(!user || user.role === 'volunteer') && (
          <button type="button" className="btn btn-sm btn-primary" onClick={() => onAction({ type: 'join', id: card.id }, `Sign me up for "${card.title}"`)}>
            {card.waitlist ? 'Join waitlist' : 'Sign me up'}
          </button>
        )}
      </div>
    </div>
  );
}

function RegistrationCard({ card, onAction, onNavigate }) {
  return (
    <div className="asst-card">
      <strong className="asst-card-title">{card.title}</strong>
      <div className="asst-card-meta">{card.when} · {card.mode === 'Online' ? 'Online' : card.city}</div>
      <div className="asst-card-meta">
        <span className={`tag ${card.status === 'confirmed' ? 'tag-ok' : 'tag-cause'}`}>{card.status === 'confirmed' ? 'Confirmed' : `Waitlist${card.waitlistPosition ? ` #${card.waitlistPosition}` : ''}`}</span>
        <span className="ms-2">Code {card.code}</span>
      </div>
      <div className="d-flex gap-2 mt-2">
        <Link className="btn btn-sm btn-outline-primary" to={`/opportunities/${card.id}`} onClick={onNavigate}>Details</Link>
        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => onAction({ type: 'cancel', id: card.registrationId }, `Cancel "${card.title}"`)}>Cancel</button>
      </div>
    </div>
  );
}

function ForecastCard({ card, onNavigate }) {
  const p = Math.round(card.probability * 100);
  return (
    <div className="asst-card">
      <strong className="asst-card-title">{card.title}</strong>
      <div className="asst-card-meta">{card.when} · {card.mode === 'Online' ? 'Online' : card.city}</div>
      <div className="asst-card-meta"><strong>{card.confirmed}/{card.capacity}</strong> confirmed · <strong className={p >= 90 ? 'text-success' : 'asst-risk'}>{p}%</strong> chance of enough volunteers{card.smartFill ? ' · Smart Fill on' : ''}</div>
      <p className="asst-advice">{card.advice}</p>
      <Link className="btn btn-sm btn-outline-primary" to={`/ngo/activities/${card.id}`} onClick={onNavigate}>Manage</Link>
    </div>
  );
}

function BotMessage({ msg, onSend, onAction, onNavigate, user, isLast }) {
  return (
    <div className="asst-msg asst-msg-bot">
      <span className="visually-hidden">Assistant: </span>
      <div className="asst-bubble" dir="auto">{msg.text}</div>
      {msg.cards?.length > 0 && (
        <div className="asst-cards">
          {msg.cards.map((c) => {
            if (c.kind === 'registration') return <RegistrationCard key={c.registrationId} card={c} onAction={onAction} onNavigate={onNavigate} />;
            if (c.kind === 'forecast') return <ForecastCard key={c.id} card={c} onNavigate={onNavigate} />;
            return <OpportunityCard key={c.id} card={c} onAction={onAction} onNavigate={onNavigate} user={user} />;
          })}
        </div>
      )}
      {msg.links?.length > 0 && (
        <div className="asst-links">
          {msg.links.map((l) => <Link key={l.to + l.label} to={l.to} className="btn btn-sm btn-link px-0 me-3" onClick={onNavigate}>{l.label} →</Link>)}
        </div>
      )}
      {isLast && msg.quickReplies?.length > 0 && (
        <div className="asst-quick" role="group" aria-label="Suggested replies">
          {msg.quickReplies.map((q) => <button type="button" key={q.label} className="asst-chip" onClick={() => onSend(q.send)}>{q.label}</button>)}
        </div>
      )}
    </div>
  );
}

export default function AssistantWidget() {
  const { user, ready } = useAuth();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [state, setState] = useState(() => load() || freshState(null));
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef(null);
  const inputRef = useRef(null);
  const launcherRef = useRef(null);
  const wasOpen = useRef(false);

  /* Keep the conversation per account. */
  useEffect(() => {
    if (!ready) return;
    setState((s) => {
      const owner = user?.id ?? null;
      if (s.owner === owner) return s;
      if (s.owner === null && owner) return { ...s, owner, messages: s.messages.length <= 1 ? [welcome(user)] : s.messages };
      return freshState(user);
    });
  }, [ready, user]);

  useEffect(() => { save(state); }, [state]);

  useLayoutEffect(() => {
    if (open && logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight;
  }, [open, state.messages.length, busy]);

  useEffect(() => {
    if (open) inputRef.current?.focus();
    else if (wasOpen.current) launcherRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const close = useCallback(() => setOpen(false), []);
  /* On phones the panel covers the page, so close it when a link inside it is followed. */
  const onNavigate = useCallback(() => { if (window.matchMedia('(max-width: 575.98px)').matches) setOpen(false); }, []);

  const send = useCallback(async (text, action) => {
    const message = text.trim();
    if (!message || busy) return;
    setBusy(true);
    setInput('');
    setState((s) => ({ ...s, messages: [...s.messages, { from: 'user', text: message }].slice(-MAX_MESSAGES) }));
    const context = state.context;
    try {
      let res;
      try {
        res = await assistant.send(message, context, action);
      } catch (err) {
        /* A conversation saved by an older version may not pass validation any more: start a fresh context. */
        if (err.status === 400 && context) res = await assistant.send(message, undefined, action);
        else throw err;
      }
      setState((s) => ({ ...s, context: res.context, messages: [...s.messages, { from: 'bot', ...res.reply }].slice(-MAX_MESSAGES) }));
      if (res.changed) window.dispatchEvent(new Event(DATA_CHANGED_EVENT));
    } catch (err) {
      const text2 = err.status === 429 ? err.message : err.status === 400 ? (err.details?.[0]?.message || err.message) : 'Sorry, I could not reach the server. Please try again.';
      setState((s) => ({ ...s, messages: [...s.messages, { from: 'bot', text: text2, error: true }].slice(-MAX_MESSAGES) }));
    } finally {
      setBusy(false);
      inputRef.current?.focus();
    }
  }, [busy, state.context]);

  const onAction = useCallback((action, label) => send(label, action), [send]);
  const restart = () => setState(freshState(user));

  const onKeyDown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };

  /* Not needed on the sign-in and sign-up pages, where it would cover the form on phones. */
  const hidden = ['/login', '/register'].includes(location.pathname) && !open;

  return (
    <>
      {!open && !hidden && (
        <button type="button" ref={launcherRef} className="asst-launcher" onClick={() => setOpen(true)} aria-haspopup="dialog" aria-expanded="false">
          <ChatIcon /> <span>Ask Athar</span>
        </button>
      )}
      {open && (
        <section className="asst-panel" role="dialog" aria-modal="false" aria-labelledby="asst-title" onKeyDown={onKeyDown}>
          <header className="asst-header">
            <div>
              <h2 id="asst-title" className="asst-title">ATHAR assistant</h2>
              <p className="asst-sub">Built-in helper · always asks before acting</p>
            </div>
            <div className="d-flex gap-1">
              <button type="button" className="asst-icon-btn" onClick={restart} title="Start a new conversation">New chat</button>
              <button type="button" className="asst-icon-btn" onClick={close} aria-label="Close the assistant">✕</button>
            </div>
          </header>
          <div className="asst-log" ref={logRef} role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversation">
            {state.messages.map((m, i) => (m.from === 'user'
              ? <div key={i} className="asst-msg asst-msg-user"><span className="visually-hidden">You: </span><div className="asst-bubble" dir="auto">{m.text}</div></div>
              : <BotMessage key={i} msg={m} onSend={send} onAction={onAction} onNavigate={onNavigate} user={user} isLast={i === state.messages.length - 1 && !busy} />))}
            {busy && <div className="asst-msg asst-msg-bot"><div className="asst-bubble asst-typing" aria-label="The assistant is typing"><span /><span /><span /></div></div>}
          </div>
          <form className="asst-form" onSubmit={(e) => { e.preventDefault(); send(input); }}>
            <label htmlFor="asst-input" className="visually-hidden">Message the assistant</label>
            <input
              id="asst-input"
              ref={inputRef}
              className="form-control"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              maxLength={500}
              autoComplete="off"
              dir="auto"
              placeholder={user?.role === 'ngo' ? 'Ask about your activities…' : 'e.g. medical in Cairo after 5pm'}
            />
            <button type="submit" className="btn btn-primary" disabled={busy || !input.trim()}>Send</button>
          </form>
        </section>
      )}
    </>
  );
}
