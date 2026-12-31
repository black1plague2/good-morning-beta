import { addDays, dayKey, forDay } from '../core/calendar.js';
import { artForKind, judge, learnRule } from '../core/judge.js';
import { applyPhrases, suggestHindi, suggestPhrases } from '../core/model.js';
import { plainLine } from '../core/phrase.js';
import { pickStyle, styles } from '../core/styles.js';
import { approveWords, makeCard, mealNotes, message, pair, validateCard, validateDraft } from '../core/words.js';
import { canPick, ownerDraft, tapMessage } from './owner.js';
import { emptyState, token } from './storage.js';

export const tapTypes = ['eat', 'proud', 'call'];
export const undoMs = 10_000;
const text = (value) => ({ text: value });
const queue = (state, note) => state.outgoing.push(note);

export function createService({ store, calendar, messenger, model, modelDeadline, now = () => new Date(),
  parentBase = '', timers = true }) {
  let timer;
  let reset = 0;
  const mornings = new Map();
  const today = () => dayKey(now());

  function publishedToday(state, day) {
    const picture = state.published;
    return picture?.day === day && !picture.proposal && picture.sources?.stamp?.key === 'sent' &&
      validateCard(picture.card, picture.sources) ? picture : null;
  }

  function arm(taps) {
    if (!timers) return;
    clearTimeout(timer);
    const times = taps.filter(({ status }) => status === 'pending').map(({ until }) => until);
    const midnight = Date.parse(`${addDays(today(), 1)}T00:00:00+05:30`);
    timer = setTimeout(() => flush().catch(() => {}), Math.max(1, Math.min(midnight, ...times) - +now()));
    timer.unref();
  }

  function keepRecent(state, day) {
    const expired = Boolean(state.current && state.current.day !== day || state.published && state.published.day !== day);
    if (state.current?.day !== day) state.current = null;
    if (state.published?.day !== day) state.published = null;
    if (state.ate?.day < day) state.ate = null;
    state.taps = state.taps.filter((tap) => tap.day >= addDays(day, -30));
    const before = state.outgoing.length;
    state.outgoing = state.outgoing.filter(({ day: sentDay, picture }) => (sentDay ?? picture?.seed ?? day) === day);
    return expired || before !== state.outgoing.length;
  }

  // Remove an outgoing message durably before attempting a service with no send id.
  async function deliver(state, save) {
    arm(state.taps);
    while (state.outgoing.length) {
      const note = state.outgoing.shift();
      await save();
      try {
        await messenger.send(note);
      } catch {
        state.deliveryMissed += 1;
        await save();
      }
    }
  }

  function collectTaps(state) {
    for (const tap of state.taps) {
      if (tap.status !== 'pending' || tap.until > +now()) continue;
      tap.status = 'ready';
      queue(state, tapMessage(tap));
    }
  }

  function flush() {
    return store.run(async (state, save) => {
      keepRecent(state, today());
      collectTaps(state);
      await save();
      await deliver(state, save);
    });
  }

  function updateDraft(current, fact, options = {}) {
    current.revision = token(8);
    current.chosen = fact?.id ?? null;
    current.draft = makeCard(fact, { quiet: current.quiet, seed: current.day, ...options });
  }

  async function prepareMorning(day) {
    const start = await store.run(async (state, save) => {
      if (day !== today()) return { status: 'skipped' };
      keepRecent(state, day);
      collectTaps(state);
      await save();
      await deliver(state, save);
      if (state.current?.day === day) return { status: state.current.status };
      if (state.pauseUntil && day < state.pauseUntil) {
        state.current = { day, status: 'paused' };
        await save();
        return { status: 'paused' };
      }
      if (state.lastMorning === day) return { status: 'skipped' };
      return { rules: state.rules, reset };
    });
    if (start.status) return start.status;

    const calendarDay = calendar.readDay ? await calendar.readDay(day) : { events: await calendar.events(day) };
    const events = forDay(calendarDay.events, day);
    const suggested = await suggestPhrases(model, events, judge(events, start.rules), modelDeadline);

    return store.run(async (state, save) => {
      if (day !== today() || start.reset !== reset) return 'skipped';
      if (state.current?.day === day) return state.current.status;
      if (state.pauseUntil && day < state.pauseUntil) {
        state.current = { day, status: 'paused' };
        await save();
        return 'paused';
      }
      if (state.lastMorning === day) return 'skipped';
      const judgement = judge(events, state.rules);
      const { quiet } = judgement;
      const decisions = applyPhrases(judgement, state.rules, suggested, events);
      const current = { day, status: 'review', decisions, quiet: quiet.length > 0, quietReasons: quiet,
        learned: state.learned, unreadRecurring: calendarDay.unreadRecurring, modelFailed: suggested.failed === true };
      state.current = current;
      state.lastMorning = day;
      state.learned = [];
      current.ate = state.ate?.day === day ? message(state.ate.key ?? 'ate', 'owner.ate') : null;
      if (current.ate) state.ate = null;
      const fact = current.ate ?? decisions.find(({ action }) => action === 'share')?.fact;
      current.style = pickStyle(day, state.recent, fact?.origin === 'agent' ? artForKind[fact.key] : undefined);
      updateDraft(current, current.quiet ? null : fact);
      queue(state, ownerDraft(current, current.learned));
      await save();
      await deliver(state, save);
      return current.status;
    });
  }

  function morning() {
    const day = today();
    if (mornings.has(day)) return mornings.get(day);
    const work = prepareMorning(day).finally(() => mornings.delete(day));
    mornings.set(day, work);
    return work;
  }

  function draftFact(current) {
    return current.draft.proposal ?? current.draft.sources.fact;
  }

  function acceptWords(current) {
    if (!current.draft.proposal) return false;
    if (!validateDraft(current.draft)) throw new Error('Invalid draft');
    const fact = approveWords(current.draft.proposal);
    const choice = current.decisions.find(({ id }) => id === fact.id);
    if (choice) choice.fact = fact;
    updateDraft(current, fact);
    return true;
  }

  function draftAction(state, key) {
    const current = state.current;
    if (!current || current.day !== today() || current.status !== 'review') return text('There is no card waiting today.');
    const [action, number] = key.split('.');
    const choice = current.decisions.find(({ id }) => id === `event.${number}`);
    if (action === 'change') return ownerDraft(current, current.learned, true);
    if (action === 'back') return ownerDraft(current, current.learned);
    if (action === 'pause') return { text: 'Pause cards for how many days?', buttons: [[1, 3, 7].map((days) =>
      ({ text: days === 1 ? '1 day' : `${days} days`, data: `d:${current.revision}:pause${days}` }))] };
    if (/^pause[137]$/.test(action)) return pause(state, Number(action.at(-1)));
    if (action === 'skip') {
      state.current = { day: current.day, status: 'skipped' };
      return text('Skipped today.');
    }
    if (action === 'words' && !acceptWords(current)) return text('There are no suggested words waiting today.');
    if (action === 'approve') {
      acceptWords(current);
      const { card, sources } = current.draft;
      if (!validateCard(card, sources)) throw new Error('Invalid card');
      const stamp = message('sent');
      const published = { day: current.day, style: current.quiet ? 'quiet' : current.style, seed: current.day,
        card: { ...card, stamp: pair(stamp) }, sources: { ...sources, stamp } };
      if (!validateCard(published.card, published.sources)) throw new Error('Invalid card');
      state.published = published;
      const summary = ownerDraft(current, current.learned);
      const approvedText = `Approved. You can forward this card. It is also on today’s parent pages.\n\n${summary.text}`;
      state.current = { day: current.day, status: 'approved', receipt: approvedText };
      if (!current.quiet) state.recent = [...state.recent, current.style].slice(-5);
      return { text: approvedText, picture: published };
    }
    if (action === 'words') return ownerDraft(current, current.learned);
    if (action === 'quiet') {
      current.quiet = true;
      updateDraft(current, null);
    } else if (action === 'style' || action === 'greet') {
      if (current.quiet) return text('The quiet card is ready. Use its Approve button when you are ready.');
      if (action === 'style') {
        const index = styles.findIndex(([id]) => id === current.style);
        current.style = styles[(index + 1) % styles.length][0];
      }
      updateDraft(current, action === 'greet' ? null : draftFact(current));
    } else if (action === 'ate') {
      if (!current.ate || current.quiet) return text('There is no meal reply for this card.');
      updateDraft(current, current.ate);
    } else if (action === 'hide' || action === 'always' || action === 'pick') {
      if (!choice?.fact) return text('That plan has no safe line. You can use a greeting.');
      if (action !== 'hide' && (current.quiet || !canPick(choice))) return text('That plan stays off the card.');
      if (action !== 'pick') {
        const rule = action === 'hide' ? 'hold' : 'share';
        const key = choice.fact.key;
        const phrased = choice.fact.origin === 'agent';
        const book = learnRule(state.rules, key, rule, phrased);
        if (!book) return text('That rule is unavailable.');
        if (state.rules[key] !== rule) {
          state.rules = book;
          state.learned = [...state.learned.filter((item) => item.key !== key), { key, action: rule }];
          current.learned = [...current.learned.filter((item) => item.key !== key), { key, action: rule }];
        }
        for (const decision of current.decisions.filter((item) => item.fact?.key === key)) {
          if (rule === 'share' && !canPick(decision)) continue;
          decision.askedFirst ??= decision.action === 'ask' ? decision.reason : null;
          decision.action = rule;
          decision.kindAllowed = rule === 'share';
          decision.reason = rule === 'hold' ? 'Your rule keeps this private' : phrased ?
            'Your rule allows this kind of plan' : 'Your rule allows a meal with a friend';
        }
      }
      if (action === 'hide') {
        const selected = current.decisions.find(({ id }) => id === current.chosen);
        updateDraft(current, selected?.action === 'hold' || current.quiet ? null : draftFact(current));
      } else {
        choice.askedFirst ??= choice.action === 'ask' ? choice.reason : null;
        if (choice.action === 'ask') {
          choice.action = 'share';
          choice.reason = 'You chose this plan';
        }
        if (choice.fact.origin === 'agent') {
          current.style = pickStyle(current.day, state.recent, artForKind[choice.fact.key]);
        }
        updateDraft(current, choice.fact);
      }
    } else return text('Use the buttons on today’s card.');
    return ownerDraft(current, current.learned);
  }

  function pause(state, days) {
    state.pauseUntil = addDays(today(), days);
    if (state.current?.day === today() && state.current.status === 'review') {
      state.current.status = 'paused';
    }
    return text(days === 1 ? 'Paused for 1 day.' : `Paused for ${days} days.`);
  }

  function ate(state, detail) {
    if (detail && !Object.hasOwn(mealNotes, detail)) return text('Choose /ate, /ate fruit, /ate lunch or /ate snack.');
    const key = detail ? mealNotes[detail] : 'ate';
    state.ate = { day: addDays(today(), 1), key };
    const reply = text('Your reply is ready for tomorrow’s card.');
    if (detail) return reply;
    state.ate.choice = token(8);
    reply.buttons = [[['fruit', 'I ate fruit'], ['lunch', 'I ate lunch'], ['snack', 'I had a snack']].map(([value, label]) =>
      ({ text: label, data: `meal:${state.ate.choice}:${value}` }))];
    return reply;
  }

  function say(state, words) {
    if (!plainLine(words)) return { note: text('Use /say followed by up to 40 letters, numbers and spaces.') };
    const day = today();
    if (state.pauseUntil && day < state.pauseUntil) return { note: text('Cards are paused. Use /resume first.') };
    state.current ??= { day, status: 'review', decisions: [], quiet: false, learned: state.learned,
      style: pickStyle(day, state.recent) };
    const current = state.current;
    if (current.status !== 'review' || current.quiet) {
      return { note: text('There is no plan card waiting for words today.') };
    }
    const fact = approveWords({ id: 'owner.say', origin: 'owner', time: '', words: [words, words] });
    updateDraft(current, fact);
    return { note: ownerDraft(current, current.learned), revision: current.revision, day, fact };
  }

  async function addHindi({ revision, day, fact }) {
    const hi = await suggestHindi(model, fact.words[1], modelDeadline);
    await store.run(async (state, save) => {
      const current = state.current;
      if (day !== today() || current?.revision !== revision || current.status !== 'review') return;
      if (hi) {
        updateDraft(current, { id: fact.id, kind: 'suggestion', origin: 'agent', time: '', words: [hi, fact.words[1]] });
      } else {
        current.modelFailed = true;
        await save();
        return;
      }
      queue(state, ownerDraft(current, current.learned));
      await save();
      await deliver(state, save);
    });
  }

  function command(state, input) {
    const [name, arg] = input.trim().toLowerCase().split(/\s+/);
    if (name === '/pause' && (!arg || /^(?:[1-9]|[12]\d|30)$/.test(arg))) return pause(state, Number(arg ?? 3));
    if (name === '/resume') {
      state.pauseUntil = null;
      if (state.current?.status === 'paused') {
        if (state.current.draft) {
          state.current.status = 'review';
          state.current.revision = token(8);
        } else state.current = null;
      }
      return text('Morning cards can resume.');
    }
    if (name === '/ate') return ate(state, arg);
    if (input.trim().toLowerCase() === 'i ate') return ate(state);
    if (name === '/pick' && /^\d{1,6}$/.test(arg)) return draftAction(state, `pick.${arg}`);
    if (name === '/meal') return draftAction(state, 'ate');
    if (name === '/quiet' || name === '/skip') {
      const day = today();
      if (!state.current && !(state.pauseUntil && day < state.pauseUntil)) {
        if (name === '/skip') {
          state.current = { day, status: 'skipped' };
          state.lastMorning = day;
          return text('Skipped today.');
        }
        state.current = { day, status: 'review', decisions: [], quiet: false, learned: state.learned,
          style: pickStyle(day, state.recent) };
      }
      return draftAction(state, name.slice(1));
    }
    if (name === '/today') {
      const current = state.current;
      if (current?.day === today() && current.status === 'review') return ownerDraft(current, current.learned);
      const picture = publishedToday(state, today());
      if (picture) return { text: current?.receipt ?? 'Today’s approved card.', picture };
      return text(mornings.has(today()) ? 'I am preparing today’s card.' : 'There is no card ready today.');
    }
    if (name === '/parent' && /^[1-9]$/.test(arg)) {
      if (!parentBase) return text('Set the address for parent pages first.');
      state.parents[arg] = { link: token(), form: token() };
      return text(`Private link for parent ${arg}.\n${parentBase}/p/${state.parents[arg].link}`);
    }
    if (name === '/status') return text(`Missed message sends ${state.deliveryMissed}. Use /today to ask for the card again.`);
    return text('Use /today, /say, /pause, /resume, /quiet, /skip, /ate, /parent, /status or /forget.');
  }

  async function owner({ id, input = '', callback = '' }) {
    let wording;
    const result = await store.run(async (state, save) => {
      const expired = keepRecent(state, today());
      if (expired) await save();
      if (state.updates.includes(id)) return false;
      if (['/forget', '/forget everything', 'forget everything', 'forget'].includes(input.trim().toLowerCase())) {
        reset += 1;
        const { lastMorning } = state;
        Object.assign(state, emptyState(), { lastMorning });
        queue(state, text('Saved cards, rules, links and taps were cleared.'));
      } else if (callback.startsWith('d:')) {
        const [, revision, action] = callback.split(':');
        queue(state, state.current?.revision === revision && action ? draftAction(state, action) : text('Open today’s card with /today.'));
      } else if (callback.startsWith('ate:')) {
        const tap = state.taps.find(({ id }) => id === callback.slice(4));
        if (tap?.type === 'eat' && tap.status === 'ready' && tap.day === today()) {
          tap.status = 'answered';
          queue(state, ate(state));
        } else queue(state, text('That reply is no longer open.'));
      } else if (callback.startsWith('meal:')) {
        const [, revision, detail] = callback.split(':');
        queue(state, state.ate?.choice === revision && state.ate.day === addDays(today(), 1) && detail
          ? ate(state, detail) : text('That reply is no longer open.'));
      } else if (/^\/say(?:\s|$)/i.test(input.trim())) {
        wording = say(state, input.trim().slice(4).trim());
        queue(state, wording.note);
      } else queue(state, command(state, input));
      state.updates = [...state.updates, id].slice(-256);
      await save();
      await deliver(state, save);
      return true;
    });
    if (model && wording?.revision) void addHindi(wording).catch(() => {});
    return result;
  }

  function parent(link, press, active) {
    return store.run(async (state, save) => {
      const day = today();
      if (keepRecent(state, day)) await save();
      const slot = Object.keys(state.parents).find((key) => state.parents[key].link === link);
      if (!slot) return null;
      const { form } = state.parents[slot];
      const ownTaps = state.taps.filter((tap) => tap.slot === slot);
      const taps = ownTaps.filter((tap) => tap.day === day);
      const selectedTap = ownTaps.find((tap) => tap.id === active);
      const canUndo = selectedTap?.status === 'pending' && selectedTap.until > +now();
      const read = (status = '') => ({
        status: status || (selectedTap?.status === 'undone' ? 'undone' : selectedTap && !canUndo ? 'recorded' : ''),
        form, remaining: Math.max(0, 5 - taps.length),
        picture: publishedToday(state, day),
        active: canUndo ? selectedTap.id : undefined,
      });
      if (!press) return read();
      if (press.form !== form) return read('invalid');
      if (press.undo) {
        const tap = ownTaps.find(({ id }) => id === press.undo);
        if (tap?.status !== 'pending' || tap.until <= +now()) return read('late');
        tap.status = 'undone';
        await save();
        arm(state.taps);
        return read('undone');
      }
      if (!tapTypes.includes(press.tap)) return read('invalid');
      if (taps.length >= 5) return read('limit');
      const tap = { id: token(12), slot, day, type: press.tap, status: 'pending', until: +now() + undoMs };
      state.taps.push(tap);
      await save();
      arm(state.taps);
      return { status: 'tapped', id: tap.id };
    });
  }

  return { morning, owner, parent, flush, close: () => clearTimeout(timer) };
}
