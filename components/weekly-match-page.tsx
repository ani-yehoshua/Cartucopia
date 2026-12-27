'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useSwipeCard } from '@/lib/swipe-card';
import { useQueryClient } from '@tanstack/react-query';
import {
  getGetWeeklyPlanningQueryKey,
  useCastWeeklyPlanningVote,
  useGetWeeklyPlanning,
  usePlaceDinnerMatch,
  useSaveWeeklyPlanningSession,
  useSuggestMeals,
} from '@/lib/api/client';
import type { WeeklyPlanningCandidate, WeeklyPlanningSession } from '@/lib/api/client';
import {
  ArrowDown, ArrowLeft, ArrowRight, CalendarDays, Check, CheckCircle2,
  ChefHat, CircleAlert, Clock3, Heart, LoaderCircle, RefreshCw, ShoppingBag,
  Maximize2, Sparkles, ThumbsDown, ThumbsUp, UsersRound, X,
} from 'lucide-react';
import { fridgeFirstFit, orderFridgeFirst } from '@/lib/fridge-first';
import type { MealSource } from '@/lib/meal-types';
import { RecipeSourceCredit } from '@/components/recipe-link-import';
import type { FridgeFirstPantryItem } from '@/lib/fridge-first';

export type WeeklyMatchMeal = {
  id: string;
  name: string;
  category: string;
  description: string;
  ingredients: string[];
  prepMinutes: number;
  instructions?: string[];
  source?: MealSource;
};

export type WeeklyMatchGrocery = {
  id: string;
  name: string;
  category: string;
  priceEstimate: number;
  selected: boolean;
  checked: boolean;
  store?: string;
};

export type WeeklyMatchPageProps = {
  weekStart: string;
  meals: WeeklyMatchMeal[];
  groceries: WeeklyMatchGrocery[];
  pantryNames: string[];
  usualStore: string;
  /** Pantry food used to put fridge-first dinners at the front of the deck. */
  pantry?: FridgeFirstPantryItem[];
  /** Called once per newly matched card this device notices. */
  onMatch?: (match: { kind: MatchKind; weekStart: string; candidate: WeeklyPlanningCandidate }) => void;
  /** The grocery side: a store-by-store swipe that adds straight to the shared list (one yes is enough). */
  groceryDeck?: ReactNode;
};

export type MatchKind = 'dinners' | 'groceries';

const asCandidate = (meal: WeeklyMatchMeal): WeeklyPlanningCandidate => ({
  id: meal.id,
  name: meal.name,
  category: meal.category,
  description: meal.description,
  ingredients: meal.ingredients,
  prepMinutes: meal.prepMinutes,
  priceEstimate: 0,
  store: '',
  source: /^(import|photo)/i.test(meal.id) ? 'imported' : 'saved',
});

const prettyDate = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric' });

const dateInWeek = (start: string, offset: number) => {
  const date = new Date(`${start}T12:00:00`);
  date.setDate(date.getDate() + offset);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};

function makeStyles() {
  return `
  @layer components{.wmp h1,.wmp h2,.wmp p{margin:0}}
  .wmp{--ink:#1E2F4F;--muted:#3E6778;--plum:#F08C5B;--pink:#D87163;--lilac:#E5C48A;--peach:#FFF2D9;--mint:#E5C48A;--butter:#FFF2D9;--line:#E5C48A;color:var(--ink);font-family:var(--app-font-sans,'DM Sans',sans-serif);max-width:1050px;margin:0 auto;padding:clamp(16px,4vw,38px) 0 42px}
  .wmp *{box-sizing:border-box}.wmp button{font:inherit}.wmp .wmp-hero{position:relative;overflow:hidden;border:1px solid #E5C48A;border-radius:30px;background:linear-gradient(120deg,#FFF2D9 0%,#FFF8EE 64%,#FBE7DC 100%);padding:clamp(22px,4vw,38px);box-shadow:0 16px 40px #1E2F4F12}
  .wmp .wmp-hero:after{content:"";position:absolute;width:210px;height:210px;right:-70px;top:-105px;border:28px solid #ffffff5c;border-radius:50%;pointer-events:none}
  .wmp h1{font-family:var(--app-font-serif,'Fraunces',serif);font-size:clamp(31px,6vw,48px);font-weight:700;letter-spacing:-.04em;line-height:1.06;margin-top:12px}.wmp .wmp-intro{font-size:14px;line-height:1.65;color:var(--muted);max-width:530px;margin-top:10px}
  .wmp .wmp-week{display:inline-flex;align-items:center;gap:8px;margin-top:22px;border:1px solid #E5C48A;background:#FFF8EE;padding:9px 13px;border-radius:999px;color:#1E2F4F;font-size:12px;font-weight:700}
  .wmp .wmp-members{position:absolute;right:28px;bottom:27px;display:flex;align-items:center;gap:9px;padding:10px 14px;border-radius:999px;background:#FFF8EE;border:1px solid #E5C48A;color:#1E2F4F;font-size:11px;font-weight:700}
  .wmp .wmp-layout{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(280px,.85fr);gap:18px;margin-top:22px;align-items:start}
  .wmp .wmp-panel{background:#FFF8EE;border:1px solid var(--line);border-radius:24px;padding:clamp(17px,3vw,24px);box-shadow:0 10px 28px #1E2F4F0b}
  .wmp .wmp-panel-top{display:flex;align-items:flex-start;justify-content:space-between;gap:14px}.wmp .wmp-top-actions{display:flex;align-items:center;gap:8px;flex-shrink:0}.wmp .wmp-focus{display:grid;place-items:center;width:38px;height:38px;border-radius:50%;border:1px solid #E5C48A;background:#FFF2D9;color:#1E2F4F}.wmp .wmp-panel.is-focused{position:fixed;left:0;right:0;top:var(--app-top,0px);height:var(--app-height,100dvh);z-index:70;margin:0;border:0;border-radius:0;overflow-y:auto;overscroll-behavior:contain;padding:max(18px,env(safe-area-inset-top)) 16px calc(28px + env(safe-area-inset-bottom));box-shadow:none}.wmp .wmp-panel.is-focused > *{max-width:560px;margin-left:auto;margin-right:auto}.wmp .wmp-titleline{display:flex;align-items:center;gap:10px}.wmp .wmp-icon{display:grid;place-items:center;width:39px;height:39px;border-radius:14px;background:var(--lilac);color:#1E2F4F;flex:none}.wmp .wmp-icon.grocery{background:var(--mint);color:#1E2F4F}
  .wmp h2{font-family:var(--app-font-serif,'Fraunces',serif);font-size:22px;letter-spacing:-.025em}.wmp .wmp-subtitle{font-size:11px;color:var(--muted);margin-top:4px}
  .wmp .wmp-toggle{display:flex;gap:5px;background:#FFF2D9;padding:4px;border-radius:999px;margin:19px 0 15px}.wmp .wmp-toggle button{flex:1;display:inline-flex;align-items:center;justify-content:center;gap:6px;border:0;background:transparent;border-radius:999px;color:#3E6778;font-weight:700;font-size:12px;min-height:40px;padding:9px;transition:background .18s,transform .2s}.wmp .wmp-toggle button[aria-pressed=true]{background:#FFF8EE;color:#1E2F4F;box-shadow:0 2px 8px #1E2F4F19}
  .wmp .wmp-card{position:relative;min-height:250px;border-radius:23px;padding:22px;background:linear-gradient(145deg,#FFF2D9,#FBE7DC);border:1px solid #E5C48A;overflow:hidden;touch-action:pan-y;transition:transform .25s cubic-bezier(.2,.8,.2,1),opacity .25s;user-select:none}
  .wmp .wmp-card.grocery{background:linear-gradient(145deg,#FBE7DC,#FFF2D9)}.wmp .wmp-card.dragging{transition:none}.wmp .wmp-card.swipe-yes{transform:translateX(95px) rotate(5deg);opacity:.35}.wmp .wmp-card.swipe-no{transform:translateX(-95px) rotate(-5deg);opacity:.35}
  .wmp .wmp-card-label{display:inline-flex;align-items:center;gap:6px;border-radius:999px;background:#FFF8EE;padding:6px 10px;color:#1E2F4F;font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}
  .wmp .wmp-card-name{font-family:var(--app-font-serif,'Fraunces',serif);font-size:clamp(25px,4vw,32px);line-height:1.14;margin-top:18px;letter-spacing:-.035em}
  .wmp .wmp-description{font-size:13px;line-height:1.6;color:#3E6778;margin-top:8px}.wmp .wmp-meta{display:flex;flex-wrap:wrap;gap:8px;margin-top:17px}.wmp .wmp-chip{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:7px 10px;background:#FFF8EE;color:#1E2F4F;font-size:10px;font-weight:700}
  .wmp .wmp-ingredient-list{margin-top:15px;display:flex;flex-wrap:wrap;gap:6px}.wmp .wmp-ingredient{font-size:10px;color:#3E6778;background:#FFF8EE;border-radius:8px;padding:5px 8px}
  .wmp .wmp-actions{display:grid;grid-template-columns:1fr 1.1fr 1fr;gap:9px;margin-top:14px}.wmp .wmp-button{border:1px solid #E5C48A;min-height:48px;border-radius:16px;background:#FFF8EE;color:#1E2F4F;display:inline-flex;align-items:center;justify-content:center;gap:7px;font-size:12px;font-weight:800;transition:transform .2s,box-shadow .2s,background .2s;cursor:pointer}.wmp .wmp-button:hover{transform:translateY(-2px);box-shadow:0 7px 15px #1E2F4F17}.wmp .wmp-button:active{transform:scale(.96)}.wmp .wmp-button.yes{background:#F08C5B;color:#1E2F4F;border-color:#F08C5B}.wmp .wmp-button:disabled{opacity:.48;cursor:not-allowed;transform:none;box-shadow:none}
  .wmp .wmp-progress{display:flex;align-items:center;justify-content:space-between;margin:13px 2px 0;color:#3E6778;font-size:10px}.wmp .wmp-progress b{color:#1E2F4F}
  .wmp .wmp-state{border-radius:19px;padding:20px;background:#FFF8EE;border:1px dashed #E5C48A;text-align:center;margin-top:14px}.wmp .wmp-state-icon{width:42px;height:42px;margin:0 auto 10px;display:grid;place-items:center;border-radius:15px;background:#E5C48A;color:#1E2F4F}.wmp .wmp-state strong{display:block;font-family:var(--app-font-serif,'Fraunces',serif);font-size:18px}.wmp .wmp-state p{font-size:11px;line-height:1.6;color:var(--muted);margin:5px auto 0;max-width:330px}
  .wmp .wmp-state .wmp-button{margin-top:13px;padding:0 17px}.wmp .wmp-alert{display:flex;align-items:flex-start;gap:9px;border:1px solid #D87163;border-radius:15px;padding:12px;color:#1E2F4F;background:#FBE7DC;font-size:11px;line-height:1.5;margin:13px 0}
  .wmp .wmp-queue{display:grid;gap:8px;margin-top:16px}.wmp .wmp-queue-item{display:flex;align-items:center;gap:10px;padding:10px 12px;border:1px solid #E5C48A;border-radius:14px;background:#FFF8EE}.wmp .wmp-queue-mark{width:8px;height:8px;border-radius:50%;background:#F08C5B}.wmp .wmp-queue-item.matched .wmp-queue-mark{background:#3E6778}.wmp .wmp-queue-name{flex:1;min-width:0;font-size:11px;font-weight:700;overflow-wrap:anywhere}.wmp .wmp-queue-note{font-size:10px;color:#3E6778}
  .wmp .wmp-side{display:grid;gap:16px}.wmp .wmp-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px}.wmp .wmp-mini-label{font-size:10px;color:#3E6778;text-transform:uppercase;letter-spacing:.12em;font-weight:800}
  .wmp .wmp-suggest{margin-top:16px;border-radius:19px;background:linear-gradient(120deg,#FFF2D9,#FBE7DC);padding:16px;border:1px solid #E5C48A}.wmp .wmp-suggest h3{font-family:var(--app-font-serif,'Fraunces',serif);font-size:18px;margin:0}.wmp .wmp-suggest p{font-size:11px;color:#3E6778;line-height:1.55;margin-top:5px}.wmp .wmp-suggest .wmp-button{margin-top:12px;width:100%;background:#FFF8EE}
  .wmp .wmp-pantry{display:flex;flex-wrap:wrap;gap:6px;margin-top:12px}.wmp .wmp-pantry span{font-size:10px;color:#1E2F4F;background:#FFF8EE;border-radius:999px;padding:6px 9px}
  .wmp .wmp-match-box{position:relative;border-radius:22px;padding:19px;background:linear-gradient(135deg,#FFF2D9,#FBE7DC 58%,#FFF8EE);border:1px solid #D87163;overflow:hidden}.wmp .wmp-match-box:after{content:"";position:absolute;inset:0;pointer-events:none;background:radial-gradient(circle at 15% 20%,#F08C5B 0 2px,transparent 3px),radial-gradient(circle at 90% 24%,#D87163 0 3px,transparent 4px),radial-gradient(circle at 80% 82%,#E5C48A 0 2px,transparent 3px);animation:wmp-sparkle 2.4s ease-in-out infinite alternate}
  .wmp .wmp-match-box h3{font-family:var(--app-font-serif,'Fraunces',serif);font-size:20px;position:relative;z-index:1}.wmp .wmp-match-box p{font-size:11px;color:#3E6778;line-height:1.5;margin-top:5px;position:relative;z-index:1}
  .wmp .wmp-place{display:grid;grid-template-columns:1fr auto;gap:8px;margin-top:14px;position:relative;z-index:1}.wmp .wmp-place select{min-width:0;border:1px solid #E5C48A;border-radius:13px;background:#FFF8EE;padding:0 10px;height:44px;color:#1E2F4F;font-size:11px}.wmp .wmp-place .wmp-button{min-height:44px;border-radius:13px;padding:0 13px}
  .wmp .wmp-budget{background:#FFF2D9;border-color:#E5C48A}.wmp .wmp-budget .wmp-icon{background:#E5C48A;color:#1E2F4F}
  .wmp .wmp-budget-row{display:flex;align-items:baseline;justify-content:space-between;margin-top:17px}.wmp .wmp-budget-total{font-family:var(--app-font-serif,'Fraunces',serif);font-size:27px}.wmp .wmp-budget-total small{font:700 11px var(--app-font-sans,'DM Sans',sans-serif);color:#3E6778}.wmp .wmp-budget-caption{font-size:10px;color:#3E6778}.wmp .wmp-budget-bar{height:8px;border-radius:999px;background:#E5C48A;margin-top:10px;overflow:hidden}.wmp .wmp-budget-fill{height:100%;border-radius:inherit;background:linear-gradient(90deg,#F08C5B,#D87163);transition:width .35s}
  .wmp .wmp-poll{display:inline-flex;align-items:center;gap:6px;font-size:10px;color:#3E6778}.wmp .wmp-skeleton{height:130px;border-radius:20px;background:linear-gradient(100deg,#FFF2D9 25%,#FFF8EE 45%,#FFF2D9 65%);background-size:200% 100%;animation:wmp-shimmer 1.3s ease-in-out infinite}
  @keyframes wmp-shimmer{to{background-position:-200% 0}}@keyframes wmp-sparkle{from{opacity:.35;transform:scale(.98)}to{opacity:.9;transform:scale(1.02)}}
  .wmp button:focus-visible,.wmp select:focus-visible{outline:3px solid #F08C5B;outline-offset:3px}.wmp [data-testid]{scroll-margin:20px}
  @media(max-width:760px){.wmp{padding-top:16px}.wmp .wmp-layout{grid-template-columns:1fr;gap:14px}.wmp .wmp-members{position:static;margin-top:17px;width:max-content}.wmp .wmp-hero:after{right:-100px;top:-125px}.wmp .wmp-card{min-height:230px}.wmp .wmp-side{grid-template-columns:1fr}.wmp .wmp-actions{position:sticky;bottom:8px;z-index:2;background:#FFF8EE;padding:7px;border-radius:19px;box-shadow:0 7px 18px #1E2F4F12}}
  @media(prefers-reduced-motion:reduce){.wmp *, .wmp *:before,.wmp *:after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}}
  .wmp .wmp-week,.wmp .wmp-members{color:#1E2F4F;border-color:#E5C48A}
  .wmp .wmp-icon,.wmp .wmp-icon.grocery,.wmp .wmp-state-icon{background:#E5C48A;color:#1E2F4F}
  .wmp .wmp-toggle{background:#E5C48A55}.wmp .wmp-toggle button{color:#3E6778}.wmp .wmp-toggle button[aria-pressed=true]{color:#1E2F4F}
  .wmp .wmp-card-label{color:#1E2F4F}.wmp .wmp-description,.wmp .wmp-meta,.wmp .wmp-chip,.wmp .wmp-ingredient,.wmp .wmp-progress,.wmp .wmp-progress b,.wmp .wmp-mini-label,.wmp .wmp-poll,.wmp .wmp-pantry span{color:#3E6778}
  .wmp .wmp-button.yes{background:#F08C5B!important;color:#1E2F4F!important;border-color:#F08C5B!important}
  .wmp .wmp-state,.wmp .wmp-suggest,.wmp .wmp-budget,.wmp .wmp-match-box{background:linear-gradient(130deg,#FFF2D9,#FBE7DC);border-color:#E5C48A}
  .wmp .wmp-match-box h3,.wmp .wmp-match-box p,.wmp .wmp-state strong,.wmp .wmp-state p,.wmp .wmp-suggest h3,.wmp .wmp-suggest p{color:#1E2F4F}
  .wmp .wmp-queue-item{background:#FFF8EE;border-color:#E5C48A}.wmp .wmp-queue-mark{background:#E5C48A}.wmp .wmp-queue-item.matched .wmp-queue-mark{background:#3E6778}
  .wmp .wmp-budget-fill{background:linear-gradient(90deg,#E5C48A,#F08C5B)}
  .wmp .wmp-alert{background:#FBE7DC;border-color:#D87163;color:#1E2F4F}
  .wmp .wmp-button:focus-visible,.wmp select:focus-visible{outline-color:#3E6778}
  .wmp .wmp-fit{display:flex;flex-wrap:wrap;gap:7px;margin-top:12px}.wmp .wmp-fit-tag{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:7px 11px;font-size:11px;font-weight:800}.wmp .wmp-fit-tag.uses{background:#3E6778;color:#FFF8EE}.wmp .wmp-fit-tag.saves{background:#F08C5B;color:#1E2F4F}
  @media(max-width:760px){.wmp .wmp-card{min-height:min(58dvh,460px);display:flex;flex-direction:column;justify-content:flex-end}.wmp .wmp-card>.wmp-card-label:first-child{margin-bottom:auto;align-self:flex-start}}
  .wmp .wmp-card-label[style]{background:#E5C48A!important;color:#1E2F4F!important}
  `;
}

export function WeeklyMatchPage({ weekStart, meals, groceries, pantryNames, usualStore, pantry = [], onMatch, groceryDeck }: WeeklyMatchPageProps) {
  const queryClient = useQueryClient();
  const queryKey = getGetWeeklyPlanningQueryKey({ weekStart });
  const planning = useGetWeeklyPlanning({ weekStart }, {
    query: { enabled: Boolean(weekStart), queryKey, refetchInterval: 5000 },
  });
  const saveSession = useSaveWeeklyPlanningSession();
  const castVote = useCastWeeklyPlanningVote();
  const placeMatch = usePlaceDinnerMatch();
  const suggestMeals = useSuggestMeals();
  const [kind, setKind] = useState<MatchKind>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('deck') === 'groceries' ? 'groceries' : 'dinners');
  const groceryDeckShown = kind === 'groceries' && Boolean(groceryDeck);
  const [suggestions, setSuggestions] = useState<WeeklyPlanningCandidate[]>([]);
  // A card that didn't get its vote comes back (a new key mounts it fresh).
  const [voteRetry, setVoteRetry] = useState(0);
  // Full-screen, flashcard-style swiping.
  const [focused, setFocused] = useState(false);
  const [placementDates, setPlacementDates] = useState<Record<string, string>>({});
  const [celebration, setCelebration] = useState('');
  const previousMatches = useRef<Set<string> | null>(null);

  const sessions = planning.data?.sessions ?? [];
  const session = sessions.find((item) => item.kind === kind);
  const baseCandidates = useMemo<WeeklyPlanningCandidate[]>(() => kind === 'dinners'
    ? [...orderFridgeFirst(meals, pantry).map((meal) => ({
      ...asCandidate(meal),
      description: meal.isSomethingNew ? `Something new · ${meal.description}` : meal.description,
    })), ...suggestions]
    : groceries.filter((item) => !item.checked).map((item) => ({
      id: item.id,
      name: item.name,
      category: item.category,
      description: `A shared-list pick for ${item.store || usualStore}.`,
      ingredients: [],
      prepMinutes: 0,
      priceEstimate: item.priceEstimate,
      store: item.store || usualStore,
      source: 'grocery-list',
    })), [kind, meals, groceries, suggestions, usualStore, pantry]);
  const activeItems = session?.items ?? [];
  const currentItem = activeItems.find((item) => item.myVote === null && !item.matched);
  const matchedItems = activeItems.filter((item) => item.matched);
  const waitingItems = activeItems.filter((item) =>
    !item.matched &&
    item.myVote !== null &&
    item.yesCount + item.noCount < (session?.memberCount ?? 1),
  );
  const passedItems = activeItems.filter((item) =>
    !item.matched && item.myVote !== null && item.noCount > 0,
  );
  const allVoted = activeItems.length > 0 && !currentItem;
  const currentFit = kind === 'dinners' && currentItem ? fridgeFirstFit(currentItem.candidate, pantry) : null;
  const matchedSpend = matchedItems.reduce((total, item) => total + item.candidate.priceEstimate, 0);
  const memberPending = Boolean(session && session.memberCount < 2);
  const weekEnd = dateInWeek(weekStart, 6);
  const weekLabel = `${prettyDate(weekStart)} – ${new Date(`${weekEnd}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;

  useEffect(() => {
    if (!planning.data) return;
    const matches = new Set(planning.data.sessions.flatMap((planningSession) =>
      planningSession.items
        .filter((item) => item.matched)
        .map((item) => `${planningSession.kind}:${item.candidate.id}`),
    ));
    if (previousMatches.current) {
      const fresh = [...matches].find((id) => !previousMatches.current?.has(id));
      if (fresh) {
        const [freshKind, candidateId] = fresh.split(':');
        const item = planning.data.sessions.find((entry) => entry.kind === freshKind)?.items
          .find((entry) => entry.candidate.id === candidateId);
        if (onMatch && item) {
          for (const id of [...matches].filter((key) => !previousMatches.current?.has(key))) {
            const [matchKind, matchId] = id.split(':');
            const matched = planning.data.sessions.find((entry) => entry.kind === matchKind)?.items
              .find((entry) => entry.candidate.id === matchId);
            if (matched) onMatch({ kind: matchKind as MatchKind, weekStart, candidate: matched.candidate });
          }
        } else {
          setCelebration(item?.candidate.name ?? 'Your household pick');
        }
      }
    }
    previousMatches.current = matches;
  }, [planning.data]);

  useEffect(() => {
    if (!celebration) return;
    const timer = window.setTimeout(() => setCelebration(''), 4_000);
    return () => window.clearTimeout(timer);
  }, [celebration]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey });
  const startSession = () => {
    if (!baseCandidates.length) return;
    saveSession.mutate({ kind, data: { weekStart, items: baseCandidates } }, { onSuccess: invalidate });
  };
  const vote = (value: boolean) => {
    if (!session || !currentItem || castVote.isPending) return;
    if ('vibrate' in navigator && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate(value ? 12 : 6);
    castVote.mutate({ data: { sessionId: session.id, itemId: currentItem.candidate.id, vote: value } }, {
      onSuccess: invalidate,
      onError: () => setVoteRetry((value) => value + 1),
    });
  };
  const { ref: cardRef, fling } = useSwipeCard<HTMLDivElement>({
    cardKey: currentItem ? `${currentItem.candidate.id}-${voteRetry}` : undefined,
    enabled: Boolean(currentItem) && !castVote.isPending,
    allow: () => Boolean(session && currentItem) && !castVote.isPending,
    onSwipe: vote,
    stayGone: true,
  });
  useEffect(() => {
    if (!focused) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setFocused(false); };
    const before = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', close);
    return () => { document.body.style.overflow = before; window.removeEventListener('keydown', close); };
  }, [focused]);
  const suggest = () => {
    if (!pantryNames.length || suggestMeals.isPending) return;
    suggestMeals.mutate({ data: { pantryItems: pantryNames, dietaryNotes: 'Suggest a few dinner ideas for this household using the pantry where possible.' } }, {
      onSuccess: (results) => {
        const mapped = results.map((meal, index) => ({
          id: `pantry-suggestion-${weekStart}-${index}-${meal.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: meal.name,
          category: meal.category,
          description: meal.summary,
          ingredients: meal.ingredients,
          prepMinutes: meal.prepMinutes,
          priceEstimate: 0,
          store: '',
          source: 'pantry-suggestion' as const,
        }));
        setSuggestions((old) => [...old.filter((item) => !mapped.some((next) => next.id === item.id)), ...mapped]);
      },
    });
  };
  const saveSuggestions = () => {
    if (!session) return;
    const known = new Set(session.items.map((item) => item.candidate.id));
    const fresh = baseCandidates.filter((item) => !known.has(item.id));
    if (!fresh.length) return;
    saveSession.mutate({ kind, data: { weekStart, items: fresh } }, { onSuccess: invalidate });
  };
  const place = (matchId: string) => {
    const date = placementDates[matchId] || weekStart;
    placeMatch.mutate({ matchId, data: { date } }, { onSuccess: invalidate });
  };

  const emptyWeek = kind === 'dinners' ? meals.length === 0 && suggestions.length === 0 : groceries.length === 0;
  const selectedTabLabel = kind === 'dinners' ? 'dinners' : 'groceries';
  const hasSession = Boolean(session && activeItems.length);
  const candidatesAlreadyInSession = new Set(activeItems.map((item) => item.candidate.id));
  const unaddedCandidates = baseCandidates.filter((item) => !candidatesAlreadyInSession.has(item.id));
  const pendingVotes = activeItems.filter((item) => item.myVote === null && !item.matched).length;
  const remainingCount = activeItems.filter((item) => !item.matched).length;

  return <div className="wmp page-enter" data-testid="page-weekly-match">
    <style>{makeStyles()}</style>
    {celebration && <div className="wmp-match-box" role="status" data-testid="status-match-celebration" style={{ position: 'fixed', zIndex: 50, top: 82, left: '50%', width: 'min(92vw,390px)', transform: 'translateX(-50%)', boxShadow: '0 16px 42px #1E2F4F22' }}>
      <h3>It’s a match!</h3><p>{celebration} is in your shared plan.</p>
    </div>}
    <header className="wmp-hero" data-testid="panel-weekly-match-intro">
      <h1>Let’s plan this week, together.</h1>
      <p className="wmp-intro">Swipe through dinner ideas and little grocery picks. When everyone’s in, your shared kitchen has a plan.</p>
      <div className="wmp-week" data-testid="text-week-dates"><CalendarDays size={15} aria-hidden="true" /> {weekLabel}</div>
      <div className="wmp-members" data-testid="status-household-privacy"><UsersRound size={16} aria-hidden="true" /> Just your household</div>
    </header>

    <div className="wmp-layout">
      <section className={`wmp-panel ${focused ? 'is-focused' : ''}`} aria-labelledby="wmp-match-heading" aria-modal={focused || undefined} role={focused ? 'dialog' : undefined} data-testid="panel-match-swipe">
        <div className="wmp-panel-top">
          <div className="wmp-titleline">
            <span className={`wmp-icon ${kind === 'groceries' ? 'grocery' : ''}`} aria-hidden="true">{kind === 'dinners' ? <ChefHat size={20}/> : <ShoppingBag size={19}/>}</span>
            <div><h2 id="wmp-match-heading">A little yes-or-no</h2><p className="wmp-subtitle">{groceryDeckShown ? 'Pick a store, then go through its whole list. A yes goes straight on it.' : 'One card at a time. Your votes stay private until a match.'}</p></div>
          </div>
          <div className="wmp-top-actions">
            {!groceryDeckShown && planning.isFetching && <span className="wmp-poll" data-testid="status-planning-refresh"><LoaderCircle size={13}/> syncing</span>}
            <button type="button" className="wmp-focus" onClick={() => setFocused((value) => !value)} aria-label={focused ? 'Leave focus mode' : 'Swipe in focus mode'} aria-pressed={focused} data-testid="button-swipe-focus">{focused ? <X size={18} aria-hidden="true"/> : <Maximize2 size={16} aria-hidden="true"/>}</button>
          </div>
        </div>

        <div className="wmp-toggle" role="group" aria-label="Choose what to match" data-testid="group-match-kind">
          <button type="button" aria-pressed={kind === 'dinners'} onClick={() => setKind('dinners')} data-testid="button-match-dinners"><ChefHat size={14} aria-hidden="true"/> Dinners</button>
          <button type="button" aria-pressed={kind === 'groceries'} onClick={() => setKind('groceries')} data-testid="button-match-groceries"><ShoppingBag size={14} aria-hidden="true"/> Groceries</button>
        </div>

        {groceryDeckShown ? groceryDeck : planning.isLoading ? <div className="wmp-skeleton" role="status" aria-label="Loading shared planning" data-testid="status-planning-loading"/> : planning.isError ? <div className="wmp-state" role="alert" data-testid="status-planning-error">
          <span className="wmp-state-icon"><CircleAlert size={20}/></span><strong>Couldn’t open the shared plan</strong><p>Give it another try. Your household’s picks are still waiting.</p>
          <button className="wmp-button" type="button" onClick={() => planning.refetch()} data-testid="button-retry-planning"><RefreshCw size={14}/> Try again</button>
        </div> : emptyWeek && !hasSession ? <div className="wmp-state" data-testid="state-empty-week">
          <span className="wmp-state-icon">{kind === 'dinners' ? <ChefHat size={20}/> : <ShoppingBag size={19}/>}</span>
          <strong>{kind === 'dinners' ? 'A blank week, full of possibility' : 'Your grocery list is taking a breather'}</strong>
          <p>{kind === 'dinners' ? 'Save a few meals first, or ask for pantry-based ideas below.' : 'Add a few things to the household grocery list, then you can vote together.'}</p>
        </div> : !hasSession ? <div className="wmp-state" data-testid="state-start-matching">
          <span className="wmp-state-icon"><Heart size={19}/></span><strong>Ready for a shared shortlist?</strong>
          <p>{baseCandidates.length ? baseCandidates.length === 1 ? `1 ${kind === 'dinners' ? 'dinner' : 'grocery'} from your kitchen is ready to vote on.` : `${baseCandidates.length} ${selectedTabLabel} from your kitchen are ready to vote on.` : `No ${selectedTabLabel} to swipe just yet.`}</p>
          <button className="wmp-button yes" type="button" disabled={!baseCandidates.length || saveSession.isPending} onClick={startSession} data-testid="button-start-matching">
            {saveSession.isPending ? <LoaderCircle size={15}/> : <ArrowRight size={15}/>} {saveSession.isPending ? 'Opening the table…' : 'Start matching'}
          </button>
          {saveSession.isError && <p role="alert" data-testid="status-session-save-error">That list didn’t save. Please try again.</p>}
        </div> : <>
          {memberPending && <div className="wmp-alert" role="status" data-testid="state-no-member-pending"><UsersRound size={16} aria-hidden="true"/><span>Your swipes save now. Matches will appear when another household member joins and votes too.</span></div>}
          {currentItem && <div
            key={`${currentItem.candidate.id}-${voteRetry}`}
            ref={cardRef}
            className={`wmp-card swipe-card ${kind === 'groceries' ? 'grocery' : ''}`}
            role="group"
            aria-label={`Vote on ${currentItem.candidate.name}`}
            data-testid={`card-candidate-${currentItem.candidate.id}`}
          >
            <div className="wmp-card-label"><Sparkles size={12}/>{currentItem.candidate.description.startsWith('Something new') ? 'Something new' : currentItem.candidate.source === 'pantry-suggestion' ? 'Pantry idea' : currentItem.candidate.source === 'imported' ? 'Photo recipe' : kind === 'dinners' ? 'From your recipe box' : currentItem.candidate.category}</div>
            <h3 className="wmp-card-name" data-testid={`text-candidate-name-${currentItem.candidate.id}`}>{currentItem.candidate.name}</h3>
            {currentFit && currentFit.usedPantryNames.length > 0 && <div className="wmp-fit" data-testid={`tags-fridge-fit-${currentItem.candidate.id}`}>
              <span className="wmp-fit-tag uses" title={currentFit.usedPantryNames.join(', ')}><Check size={12} aria-hidden="true"/>Uses {currentFit.usedPantryNames.length} {currentFit.usedPantryNames.length === 1 ? 'thing' : 'things'} you already have</span>
              {currentFit.savesAbout >= 0.5 && <span className="wmp-fit-tag saves">Saves about ${Math.round(currentFit.savesAbout)}</span>}
            </div>}
            {kind === 'dinners' && (() => { const source = meals.find((meal) => meal.id === currentItem.candidate.id)?.source; return source ? <RecipeSourceCredit source={source} className="wmp-source" testId={`text-candidate-source-${currentItem.candidate.id}`}/> : null; })()}
            <p className="wmp-description">{currentItem.candidate.description.replace(/^Something new · /, '') || (kind === 'groceries' ? 'A useful pick for this week’s shop.' : 'A saved favorite for the dinner table.')}</p>
            <div className="wmp-meta">
              {kind === 'dinners' ? <span className="wmp-chip"><Clock3 size={12}/>{currentItem.candidate.prepMinutes} min</span> : <>
                <span className="wmp-chip">{currentItem.candidate.store || usualStore}</span>
                <span className="wmp-chip">${currentItem.candidate.priceEstimate.toFixed(2)} est.</span>
              </>}
              {currentItem.candidate.category && <span className="wmp-chip">{currentItem.candidate.category}</span>}
            </div>
            {currentItem.candidate.ingredients.length > 0 && <div className="wmp-ingredient-list">{currentItem.candidate.ingredients.slice(0, 5).map((ingredient) => <span className="wmp-ingredient" key={ingredient}>{ingredient}</span>)}</div>}
            <span className="swipe-stamp swipe-stamp-yes" aria-hidden="true">I’m in</span>
            <span className="swipe-stamp swipe-stamp-no" aria-hidden="true">Pass</span>
          </div>}
          {currentItem && <div className="wmp-actions" data-testid="group-vote-actions">
            <button className="wmp-button" type="button" disabled={castVote.isPending} onClick={() => fling(false)} aria-label={`Pass on ${currentItem.candidate.name}`} data-testid={`button-vote-no-${currentItem.candidate.id}`}><ThumbsDown size={16}/> Pass</button>
            <button className="wmp-button yes" type="button" disabled={castVote.isPending} onClick={() => fling(true)} aria-label={`Like ${currentItem.candidate.name}`} data-testid={`button-vote-yes-${currentItem.candidate.id}`}><Heart size={16}/> I’m in</button>
            <span className="wmp-button" aria-hidden="true"><ArrowDown size={15}/> swipe</span>
          </div>}
          {castVote.isError && <div className="wmp-alert" role="alert" data-testid="status-vote-error"><CircleAlert size={15}/> Vote didn’t stick. Try that card again.</div>}
          {allVoted && matchedItems.length === 0 && <div className="wmp-state" data-testid="state-no-match">
            <span className="wmp-state-icon"><Heart size={19}/></span><strong>{memberPending ? 'Your picks are saved' : 'No shared yeses just yet'}</strong>
            <p>{memberPending
              ? 'A match will appear after another household member joins and shares their picks.'
              : 'You’ve seen every card in this round. Add another idea or grocery pick and keep the household conversation going.'}</p>
          </div>}
          {allVoted && matchedItems.length > 0 && <div className="wmp-match-box" data-testid="state-matched-celebration">
            <h3>A few things clicked!</h3><p>{matchedItems.length} shared {kind === 'dinners' ? 'dinner idea' : 'grocery pick'}{matchedItems.length === 1 ? '' : 's'} are ready for the next step.</p>
          </div>}
          <div className="wmp-progress" data-testid="status-match-progress"><span><b>{pendingVotes}</b> to vote · <b>{matchedItems.length}</b> shared</span><span>{remainingCount} in this round</span></div>
          {matchedItems.length > 0 && <div className="wmp-queue" aria-label="Shared matches">
            {matchedItems.map((item) => <div className="wmp-queue-item matched" key={item.candidate.id} data-testid={`row-match-${item.candidate.id}`}>
              <span className="wmp-queue-mark"><Check size={11}/></span><span className="wmp-queue-name" data-testid={`text-match-name-${item.candidate.id}`}>{item.candidate.name}</span>
              {item.plannedDate ? <span className="wmp-queue-note" data-testid={`status-match-placed-${item.candidate.id}`}>{prettyDate(item.plannedDate)}</span> : <span className="wmp-queue-note">{item.yesCount} yes</span>}
            </div>)}
          </div>}
          {(waitingItems.length > 0 || passedItems.length > 0) && <div className="wmp-queue" aria-label="Unmatched household decisions" data-testid="list-unmatched-decisions">
            {waitingItems.map((item) => <div className="wmp-queue-item" key={`waiting-${item.candidate.id}`} data-testid={`row-awaiting-vote-${item.candidate.id}`}>
              <span className="wmp-queue-mark"/><span className="wmp-queue-name">{item.candidate.name}</span><span className="wmp-queue-note">Waiting on another vote</span>
            </div>)}
            {passedItems.map((item) => <div className="wmp-queue-item" key={`passed-${item.candidate.id}`} data-testid={`row-not-matched-${item.candidate.id}`}>
              <span className="wmp-queue-mark"/><span className="wmp-queue-name">{item.candidate.name}</span><span className="wmp-queue-note">Not a shared yes</span>
            </div>)}
          </div>}
          {unaddedCandidates.length > 0 && <button className="wmp-button" style={{ width: '100%', marginTop: 14 }} type="button" disabled={saveSession.isPending} onClick={saveSuggestions} data-testid="button-add-more-candidates"><PlusIcon/> Add {unaddedCandidates.length} more from my kitchen</button>}
          {saveSession.isError && <p role="alert" style={{ color: '#1E2F4F', fontSize: 11, marginTop: 8 }} data-testid="status-add-candidates-error">Couldn’t add those picks. Try again.</p>}
        </>}
      </section>

      <aside className="wmp-side">
        <section className="wmp-panel" data-testid="panel-shared-matches">
          <div className="wmp-section-head"><div><div className="wmp-mini-label">Your table</div><h2 style={{ marginTop: 5 }}>Shared matches</h2></div><span className="wmp-icon" aria-hidden="true"><CheckCircle2 size={19}/></span></div>
          {matchedItems.length === 0 ? <div className="wmp-state" data-testid="state-no-shared-matches"><span className="wmp-state-icon"><Heart size={18}/></span><strong>Nothing matched yet</strong><p>When both of you say yes, your picks will gather here.</p></div> : <div className="wmp-queue">
            {matchedItems.map((item) => <div className="wmp-queue-item matched" key={item.candidate.id} data-testid={`row-shared-match-${item.candidate.id}`}>
              <span className="wmp-queue-mark"><Check size={11}/></span><span className="wmp-queue-name">{item.candidate.name}</span>
              {item.candidate.priceEstimate > 0 && <span className="wmp-queue-note">${item.candidate.priceEstimate.toFixed(2)}</span>}
            </div>)}
          </div>}
          {matchedItems.filter((item) => item.candidate.source !== 'grocery-list' && item.matchId && !item.plannedDate).map((item) => {
            const date = placementDates[item.matchId!] || weekStart;
            return <div className="wmp-match-box" key={item.matchId} style={{ marginTop: 12 }} data-testid={`panel-place-match-${item.matchId}`}>
              <h3>Put it on the week</h3><p>{item.candidate.name} is a household yes. Pick its dinner night.</p>
              <div className="wmp-place">
                <select aria-label={`Choose a night for ${item.candidate.name}`} value={date} onChange={(event) => setPlacementDates((old) => ({ ...old, [item.matchId!]: event.target.value }))} data-testid={`select-place-date-${item.matchId}`}>
                  {Array.from({ length: 7 }, (_, index) => dateInWeek(weekStart, index)).map((day) => <option value={day} key={day}>{prettyDate(day)}</option>)}
                </select>
                <button className="wmp-button yes" type="button" disabled={placeMatch.isPending} onClick={() => place(item.matchId!)} data-testid={`button-place-match-${item.matchId}`}><CalendarDays size={14}/> Place</button>
              </div>
            </div>;
          })}
          {placeMatch.isError && <div className="wmp-alert" role="alert" data-testid="status-place-error"><CircleAlert size={15}/> That dinner didn’t land on the calendar. Try again.</div>}
        </section>

        {!groceryDeck && <section className="wmp-panel" data-testid="panel-grocery-budget">
          <div className="wmp-section-head"><div><div className="wmp-mini-label">Little shop check</div><h2 style={{ marginTop: 5 }}>Shared grocery picks</h2></div><span className="wmp-icon grocery" aria-hidden="true"><ShoppingBag size={18}/></span></div>
          <div className="wmp-budget-row"><strong className="wmp-budget-total" data-testid="text-matched-grocery-total">${matchedSpend.toFixed(2)} <small>matched</small></strong><span className="wmp-budget-caption" data-testid="text-grocery-store">{usualStore || 'Usual store'}</span></div>
          <div className="wmp-budget-bar" aria-label={`${matchedSpend.toFixed(2)} dollars of estimated matched groceries`}><div className="wmp-budget-fill" style={{ width: `${Math.min(100, (matchedSpend / 100) * 100)}%` }}/></div>
          <p className="wmp-subtitle" style={{ marginTop: 10 }} data-testid="text-grocery-budget-note">{matchedItems.filter((item) => item.candidate.source === 'grocery-list').length ? 'A tidy little shortlist, with estimates from your list.' : 'As grocery picks match, their estimated total will collect here.'}</p>
          {matchedSpend > 0 && matchedSpend < 100 && <div className="wmp-poll" style={{ marginTop: 9, color: '#3E6778' }} data-testid="status-under-budget"><Sparkles size={13}/> Nice and easy on the shop</div>}
        </section>}

        {kind === 'dinners' && <section className="wmp-suggest" data-testid="panel-pantry-suggestions">
          <h3>Make something from what’s here</h3>
          <p>Ask for dinner inspiration based on your pantry, then add the ideas to this private household round.</p>
          {pantryNames.length ? <div className="wmp-pantry" aria-label="Pantry ingredients">{pantryNames.slice(0, 6).map((name) => <span key={name} data-testid={`tag-pantry-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>{name}</span>)}</div> : <p style={{ fontStyle: 'italic' }}>No pantry items to draw from right now.</p>}
          <button className="wmp-button" type="button" disabled={!pantryNames.length || suggestMeals.isPending} onClick={suggest} data-testid="button-suggest-pantry-meals">
            {suggestMeals.isPending ? <LoaderCircle size={15}/> : <Sparkles size={15}/>} {suggestMeals.isPending ? 'Finding a few ideas…' : 'Find pantry dinner ideas'}
          </button>
          {suggestMeals.isError && <p role="alert" data-testid="status-suggestion-error">Couldn’t make ideas just now. Please try again.</p>}
          {suggestions.length > 0 && <div className="wmp-queue" data-testid="list-pantry-suggestions">{suggestions.map((item) => <div className="wmp-queue-item" key={item.id} data-testid={`row-pantry-suggestion-${item.id}`}><span className="wmp-queue-mark"/><span className="wmp-queue-name">{item.name}</span><span className="wmp-queue-note">{item.prepMinutes} min</span></div>)}</div>}
          {suggestions.length > 0 && !hasSession && <button className="wmp-button yes" type="button" style={{ width: '100%', marginTop: 11 }} disabled={saveSession.isPending} onClick={startSession} data-testid="button-start-with-suggestions"><ArrowRight size={14}/> Start with these ideas</button>}
          {suggestions.length > 0 && hasSession && unaddedCandidates.length > 0 && <button className="wmp-button" type="button" style={{ width: '100%', marginTop: 11 }} disabled={saveSession.isPending} onClick={saveSuggestions} data-testid="button-add-pantry-suggestions"><ArrowRight size={14}/> Add ideas to the round</button>}
        </section>}
      </aside>
    </div>
  </div>;
}

function PlusIcon() {
  return <ArrowRight size={14}/>;
}

export default WeeklyMatchPage;
