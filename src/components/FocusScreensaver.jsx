import React, { useState, useEffect, useRef } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Plus,
  Minus,
  BellOff,
  Volume2,
  VolumeX,
  ArrowLeft,
  Zap,
  Save,
  Check,
  CheckCircle2,
  HelpCircle,
  Trophy,
  FileText,
  X,
  Square
} from 'lucide-react';
import ExerciseSilhouette from './ExerciseSilhouette';
import {
  getDisplayExerciseName,
  getCanonicalExerciseKey,
  getExerciseCompletionKey,
  isOptionalExercise,
  isTimeBasedExercise,
  getRepsPlaceholder,
  parseRestSeconds,
  cleanAdvancedTechnique
} from '../utils/exerciseNormalizer';
import { findGlossaryEntriesForTechnique } from '../utils/glossaryData';
import {
  formatWeightDisplay,
  formatMetricValue,
  formatStopwatchClock,
  computeStopwatchElapsedSec,
  parsePtBrNumber
} from '../utils/numberFormat';
import { TIMER_VOLUME_LEVELS, unlockTimerAudio } from '../utils/timerAudio';

const ULTRA_ECO_IDLE_MS = 12 * 1000;
const WAKELOCK_IDLE_RELEASE_MS = 90 * 1000;

function FocusScreensaverContent({
  exercise,
  pairContext = null,
  lastLog,
  prLog = null,
  todaySetsCount = 0,
  isCompleted = false,
  timer,
  onSaveSet,
  onToggleComplete,
  onExit,
  isFemale,
  isUltraEco,
  setIsUltraEco,
  setIsInputFocused,
  setIsStopwatchRunning,
  infoOverlay,
  setInfoOverlay,
  initialDraft = null,
  onDraftChange
}) {
  // Pré-preenche carga/tempo com rascunho preservado na troca 1/2 <-> 2/2 ou última série de hoje
  const [weight, setWeight] = useState(() => {
    if (initialDraft && initialDraft.weight !== undefined) return initialDraft.weight;
    return todaySetsCount > 0 && lastLog ? formatWeightDisplay(lastLog.weight) : '';
  });
  const [reps, setReps] = useState(() =>
    initialDraft && initialDraft.reps !== undefined ? initialDraft.reps : ''
  );
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [pairBalancedNote, setPairBalancedNote] = useState(false);
  const [swRunning, setSwRunning] = useState(false);
  const [swElapsed, setSwElapsed] = useState(0);
  const savedFeedbackRef = useRef(null);
  const swStartRef = useRef(null);
  const repsInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (savedFeedbackRef.current) clearTimeout(savedFeedbackRef.current);
      setIsStopwatchRunning?.(false);
    };
  }, [setIsStopwatchRunning]);

  useEffect(() => {
    setIsStopwatchRunning?.(swRunning);
    if (!swRunning) return undefined;
    const id = setInterval(() => {
      if (swStartRef.current) {
        setSwElapsed(Math.max(0, Math.floor((Date.now() - swStartRef.current) / 1000)));
      }
    }, 200);
    return () => clearInterval(id);
  }, [swRunning, setIsStopwatchRunning]);

  const rawName = exercise['Exercício'] || '';
  const isOptional = isOptionalExercise(rawName);
  const isTimeBased = isTimeBasedExercise(exercise);
  const displayName = getDisplayExerciseName(rawName);
  const canonicalKey = getCanonicalExerciseKey(rawName);
  const completionKey = getExerciseCompletionKey(exercise);
  const legacyCanonicalKey = isOptional ? null : canonicalKey;
  const ordem = String(exercise['Ordem'] || '').trim();
  const showOrdem = Boolean(ordem) && ordem !== '99';
  const muscleSpec = String(exercise['Especificação do grupo muscular'] || '').trim();
  const executionText = String(exercise['Modo de execução'] || '').trim();
  const noteText = String(exercise['Observação'] || '').trim();
  const cadence = String(exercise['Cadência'] || '').trim();

  const advancedTechnique = cleanAdvancedTechnique(exercise['Técnica Avançada']);
  const restDescription = (exercise['Descanso'] || '').trim() || '60-75s (Hipertrofia controlada)';
  const isPairFirstStep = Boolean(pairContext && pairContext.step === 1 && pairContext.onSwitchToPartner);
  const isPairSecondStep = Boolean(pairContext && pairContext.step === 2);
  const restSeconds = parseRestSeconds(
    restDescription,
    advancedTechnique,
    exercise['Grupo muscular'],
    pairContext?.step || null
  );
  const isPairZeroTransition =
    isPairFirstStep &&
    restSeconds === 0 &&
    !timer.isRunning &&
    !timer.isAlarmRinging &&
    !timer.justFinished;

  const defaultRepsPlaceholder = getRepsPlaceholder(exercise['Séries/Reps']);
  const canSave = !Number.isNaN(parsePtBrNumber(weight));

  const formatTime = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${m}:${s < 10 ? '0' : ''}${s}`;
  };

  const effectiveSeconds =
    timer.isRunning || timer.isAlarmRinging || timer.justFinished || timer.secondsLeft > 0
      ? timer.secondsLeft
      : restSeconds;

  const progressPct =
    timer.totalSeconds > 0 && (timer.isRunning || timer.justFinished || timer.isAlarmRinging)
      ? Math.min(100, Math.round(((timer.totalSeconds - timer.secondsLeft) / timer.totalSeconds) * 100))
      : 0;

  const updateWeight = (nextWeight) => {
    setWeight(nextWeight);
    onDraftChange?.(rawName, { weight: nextWeight, reps });
  };

  const updateReps = (nextReps) => {
    setReps(nextReps);
    onDraftChange?.(rawName, { weight, reps: nextReps });
  };

  const handleQuickFillLast = () => {
    if (!lastLog) return;
    const nextW = formatWeightDisplay(lastLog.weight);
    const nextR = !isTimeBased && lastLog.reps ? String(lastLog.reps) : reps;
    setWeight(nextW);
    if (!isTimeBased && lastLog.reps) setReps(nextR);
    onDraftChange?.(rawName, { weight: nextW, reps: nextR });
  };

  const handleQuickFillPr = () => {
    if (!prLog) return;
    const nextW = formatWeightDisplay(prLog.weight);
    const nextR = !isTimeBased && prLog.reps ? String(prLog.reps) : reps;
    setWeight(nextW);
    if (!isTimeBased && prLog.reps) setReps(nextR);
    onDraftChange?.(rawName, { weight: nextW, reps: nextR });
  };

  const handleJumpToPartner = (forceResetTimer = false) => {
    if (!pairContext?.onSwitchToPartner) return;
    setInfoOverlay(null);
    setIsUltraEco(false);
    pairContext.onSwitchToPartner({ forceResetTimer });
  };

  const lastLogLabel = lastLog
    ? `${formatMetricValue(lastLog.weight, isTimeBased)}${!isTimeBased && lastLog.reps ? `×${lastLog.reps}` : ''}`
    : '';
  const prLogLabel = prLog
    ? `${formatMetricValue(prLog.weight, isTimeBased)}${!isTimeBased && prLog.reps ? `×${prLog.reps}` : ''}`
    : '';
  const isSameLastAndPr = Boolean(
    lastLog &&
      prLog &&
      formatWeightDisplay(lastLog.weight) === formatWeightDisplay(prLog.weight) &&
      (isTimeBased || String(lastLog.reps || '') === String(prLog.reps || ''))
  );

  const commitFocusSave = (rawVal) => {
    if (!onSaveSet) return false;
    const saved = onSaveSet(canonicalKey, displayName, rawVal, isTimeBased ? '' : reps, restSeconds, exercise);
    if (!saved) return false;
    if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsInputFocused(false);
    onDraftChange?.(rawName, null);

    const hasPendingPartnerAhead =
      isPairFirstStep && (pairContext?.partnerTodaySetsCount ?? 0) > todaySetsCount;

    if (isPairFirstStep && !hasPendingPartnerAhead) {
      setReps('');
      setPairBalancedNote(false);
      handleJumpToPartner(false);
      return true;
    }

    if (hasPendingPartnerAhead) {
      setReps('');
      setPairBalancedNote(true);
      setSavedSuccess(true);
      if (savedFeedbackRef.current) clearTimeout(savedFeedbackRef.current);
      savedFeedbackRef.current = setTimeout(() => {
        setSavedSuccess(false);
        setPairBalancedNote(false);
      }, 2200);
      return true;
    }

    timer.startTimer(restSeconds, false, displayName);
    setReps('');
    setPairBalancedNote(false);
    setSavedSuccess(true);
    if (savedFeedbackRef.current) clearTimeout(savedFeedbackRef.current);
    savedFeedbackRef.current = setTimeout(() => setSavedSuccess(false), 1800);
    return true;
  };

  const handleSaveSetInFocus = (e) => {
    if (e) e.preventDefault();
    if (!canSave) return;
    commitFocusSave(weight);
  };

  const handleStartFocusStopwatch = () => {
    unlockTimerAudio();
    swStartRef.current = Date.now();
    setSwElapsed(0);
    setSwRunning(true);
  };

  const handleStopFocusStopwatch = () => {
    const secs = computeStopwatchElapsedSec(swStartRef.current, swElapsed);
    swStartRef.current = null;
    setSwRunning(false);
    setSwElapsed(secs);
    setWeight(String(secs));
    commitFocusSave(String(secs));
  };

  const handleCompleteInFocus = () => {
    if (onToggleComplete && !isCompleted) {
      onToggleComplete(completionKey, displayName, legacyCanonicalKey);
    }
    onExit(true);
  };

  const techniqueMatches = advancedTechnique
    ? findGlossaryEntriesForTechnique(advancedTechnique)
    : [];

  const showUltraEcoView = isUltraEco && !timer.isAlarmRinging && !infoOverlay;
  const volumeLabel = TIMER_VOLUME_LEVELS[timer.volumeLevel]?.label || 'Alto';

  // ESTÁGIO 2: ULTRA ECO OLED (>92–95% pixels #000000 desligados + zero scroll + UX coerente 1/2 -> 2/2)
  if (showUltraEcoView) {
    const ultraEcoStatus = timer.isRunning
      ? 'Descansando'
      : timer.justFinished
      ? isPairSecondStep
        ? 'Pronto • Voltar p/ 1/2'
        : 'Pronto'
      : isPairSecondStep
      ? 'Executar agora'
      : 'Aguardando série';

    return (
      <div
        onClick={() => setIsUltraEco(false)}
        className="fixed inset-0 z-50 h-[100dvh] overflow-hidden bg-black text-zinc-500 flex flex-col items-center justify-between px-safe pt-safe-screen pb-safe-screen select-none cursor-pointer"
        role="dialog"
        aria-modal="true"
        aria-label="Modo Foco Ultra Eco OLED — toque para acordar controles"
      >
        <div className="w-full max-w-sm flex items-center justify-between gap-2 text-[0.7rem] text-zinc-700 uppercase tracking-widest">
          <span className="truncate">
            Eco OLED • {showOrdem ? `#${ordem} • ` : ''}
            {pairContext
              ? `${pairContext.pairType} ${pairContext.step}/${pairContext.total}`
              : exercise['Grupo muscular']}
          </span>
          <span className="flex-shrink-0 font-mono normal-case tracking-normal">
            {pairContext
              ? pairContext.step === 1
                ? `Par: 1ª (${todaySetsCount}×) • 2ª (${pairContext.partnerTodaySetsCount ?? 0}×)`
                : `Par: 1ª (${pairContext.partnerTodaySetsCount ?? 0}×) • 2ª (${todaySetsCount}×)`
              : todaySetsCount > 0
              ? `${todaySetsCount} ${todaySetsCount === 1 ? 'série' : 'séries'}`
              : 'True Black'}
          </span>
        </div>

        <div className="w-full max-w-sm flex flex-col items-center text-center my-auto anim-oled-drift opacity-60">
          <ExerciseSilhouette
            exerciseName={displayName}
            muscleGroup={exercise['Grupo muscular']}
            accentColor={isFemale ? '#be185d' : '#0369a1'}
            sizeClass="eco-silhouette-s2"
            lowPower
            paused={!timer.isRunning}
          />

          <h2 className="text-base font-bold text-zinc-400 leading-snug mt-2 px-4 line-clamp-2">
            {displayName}
          </h2>
          {muscleSpec && (
            <span className="text-xs text-zinc-600 truncate max-w-[92%] mt-0.5 eco-hide-short">
              {muscleSpec}
            </span>
          )}

          {/* Faixa de telemetria R7 em 3 pílulas True Black (Séries/Reps + Cadência obrigatória + Descanso) */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2.5 text-xs">
            <span className="bg-black border border-zinc-900 px-2.5 py-1 rounded-full text-zinc-400">
              {exercise['Séries/Reps']}
            </span>
            <span
              data-testid="ultra-eco-cadence"
              className="bg-black border border-zinc-900 px-2.5 py-1 rounded-full font-mono text-zinc-300"
            >
              {cadence ? `Cad. ${cadence}` : 'Cad. Livre'}
            </span>
            <span className="bg-black border border-zinc-900 px-2.5 py-1 rounded-full text-zinc-500">
              {isPairFirstStep && restSeconds === 0 ? 'Par 0s' : `Desc. ${restSeconds}s`}
            </span>
          </div>

          {/* Referência compacta de Carga (Última & PR) */}
          {(lastLogLabel || prLogLabel) && (
            <div className="font-mono text-xs text-zinc-500 mt-2 px-3 truncate max-w-full">
              {isSameLastAndPr ? (
                <span>Última/PR: {lastLogLabel}</span>
              ) : (
                <>
                  {lastLogLabel && <span>Última: {lastLogLabel}</span>}
                  {lastLogLabel && prLogLabel && <span> • </span>}
                  {prLogLabel && <span>PR: {prLogLabel}</span>}
                </>
              )}
            </div>
          )}

          {/* Técnica Avançada (quando existir) */}
          {advancedTechnique && (
            <div className="mt-1.5 max-w-[92%] bg-black border border-amber-950/70 px-2.5 py-0.5 rounded-full text-[11px] text-amber-600/80 truncate">
              {advancedTechnique}
            </div>
          )}

          {isPairZeroTransition ? (
            <div
              data-testid="ultra-eco-pair-transition"
              className="mt-4 flex flex-col items-center gap-1 w-full px-3"
            >
              <div className="text-4xl sm:text-5xl font-mono font-bold tracking-tight text-amber-500/80">
                {formatTime(effectiveSeconds)}
              </div>
              <span className="text-xs font-extrabold uppercase tracking-widest text-amber-400/90 mt-0.5">
                Sem descanso • Seguir para 2/2
              </span>
              <span className="text-xs text-zinc-400 truncate max-w-[92%]">
                → {pairContext.partnerName}
              </span>
            </div>
          ) : (
            <>
              <div
                className={`text-4xl sm:text-5xl font-mono font-bold tracking-tight mt-4 ${
                  timer.justFinished ? 'text-emerald-500/80' : 'text-zinc-400'
                }`}
              >
                {formatTime(effectiveSeconds)}
              </div>
              <span className="text-xs text-zinc-600 uppercase tracking-widest mt-1">
                {ultraEcoStatus}
              </span>
            </>
          )}
        </div>

        {/* Rodapé + botão explícito de retorno p/ 1/2 quando descanso do par termina */}
        <div className="w-full max-w-sm flex flex-col items-center gap-2">
          {isPairSecondStep && timer.justFinished && !timer.isRunning && pairContext?.onSwitchToPartner && (
            <button
              type="button"
              data-testid="ultra-eco-return-first"
              onClick={(e) => {
                e.stopPropagation();
                handleJumpToPartner(true);
              }}
              className="min-h-[44px] px-4 py-1.5 rounded-full bg-black border border-emerald-700/80 hover:border-emerald-500 text-emerald-400 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Próxima série • Voltar p/ 1/2</span>
            </button>
          )}
          <div className="text-xs text-zinc-700 tracking-wide text-center">
            {isPairZeroTransition
              ? 'Toque na tela para registrar 1/2'
              : 'Toque na tela para registrar série ou sair'}
          </div>
        </div>
      </div>
    );
  }

  const stage1TimerStatus = timer.isRunning
    ? 'Descansando'
    : timer.justFinished
    ? isPairSecondStep
      ? 'Pronto • Voltar p/ 1/2'
      : 'Pronto para a série!'
    : isPairSecondStep
    ? 'Executar agora • Pós-par'
    : 'Aguardando série';

  // ESTÁGIO 1: INTERATIVO DIMMED (Zero-scroll no iPhone 15 e iPhone SE; overflow-y-auto apenas como guarda de teclado iOS)
  return (
    <div
      className="fixed inset-0 z-50 h-[100dvh] bg-black text-zinc-400 flex flex-col items-center justify-between px-safe pt-safe-screen pb-safe-screen overflow-y-auto overscroll-contain ui-fade-in"
      role="dialog"
      aria-modal="true"
      aria-label="Modo Foco OLED"
    >
      {/* Topo discreto em 1 linha */}
      <div className="w-full max-w-sm flex items-center justify-between text-[11px] text-zinc-600 uppercase tracking-widest flex-shrink-0">
        <span>Modo Foco • Eco OLED</span>
        {pairContext ? (
          <span
            data-testid="focus-pair-progress"
            className="text-amber-400/90 font-bold normal-case tracking-normal font-mono"
          >
            {pairContext.step === 1
              ? `Par: 1ª (${todaySetsCount}×) • 2ª (${pairContext.partnerTodaySetsCount ?? 0}×)`
              : `Par: 1ª (${pairContext.partnerTodaySetsCount ?? 0}×) • 2ª (${todaySetsCount}×)`}
          </span>
        ) : todaySetsCount > 0 ? (
          <span className="text-emerald-500/80 font-bold normal-case tracking-normal">
            {todaySetsCount} {todaySetsCount === 1 ? 'série feita' : 'séries feitas'}
          </span>
        ) : (
          <span className="text-zinc-700 eco-hide-short">90% True Black</span>
        )}
      </div>

      {/* Conteúdo central distribuído sem overflow vertical */}
      <div className="w-full max-w-sm flex-1 flex flex-col justify-evenly min-h-0 py-1 gap-2">
        {/* Cabeçalho horizontal (ganha ~102px verticais sem encolher fontes) */}
        <div className="w-full flex flex-col gap-2 anim-oled-drift select-none">
          <div className="flex items-center gap-3 text-left">
            <ExerciseSilhouette
              exerciseName={displayName}
              muscleGroup={exercise['Grupo muscular']}
              accentColor={timer.isAlarmRinging ? '#10b981' : isFemale ? '#db2777' : '#0284c7'}
              sizeClass="eco-silhouette-s1 flex-shrink-0"
              lowPower
            />
            <div className="min-w-0 flex-1">
              <span className="block text-[11px] font-bold uppercase tracking-wider text-sky-400 truncate">
                {showOrdem ? `#${ordem} • ` : ''}
                {pairContext ? `${pairContext.pairType} ${pairContext.step}/${pairContext.total} • ` : ''}
                {exercise['Grupo muscular']}
              </span>
              <h2 className="text-sm sm:text-base font-bold text-zinc-200 leading-tight line-clamp-2 mt-0.5">
                {displayName}
              </h2>
              {muscleSpec && (
                <p className="text-[11px] text-zinc-500 truncate mt-0.5 eco-hide-short">{muscleSpec}</p>
              )}
            </div>
          </div>

          {/* Linha 1: Telemetria essencial (Séries, Cadência, Descanso) */}
          <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px] font-medium">
            <span className="bg-black border border-zinc-900 px-2 py-0.5 rounded-full text-zinc-400">
              {exercise['Séries/Reps']}
            </span>
            <span className="bg-black border border-zinc-900 px-2 py-0.5 rounded-full font-mono text-zinc-300">
              Cad. {cadence || 'Livre'}
            </span>
            <span className="bg-black border border-zinc-900 px-2 py-0.5 rounded-full text-zinc-500">
              {isPairFirstStep && restSeconds === 0 ? 'Par 0s' : `Desc. ${restSeconds}s`}
            </span>
          </div>

          {/* Linha 2: Ações rápidas (Última/PR fundido se igual + Execução & Nota + Técnica Avançada em overlay) */}
          {(lastLog || prLog || executionText || noteText || advancedTechnique) && (
            <div className="flex flex-wrap items-center justify-center gap-1.5 text-[11px]">
              {isSameLastAndPr ? (
                <button
                  type="button"
                  onClick={handleQuickFillLast}
                  title="Toque para preencher carga e reps da última série / PR"
                  className="min-h-[32px] bg-black hover:border-emerald-800 border border-emerald-950 px-2.5 py-0.5 rounded-full text-emerald-500/85 font-mono transition-colors cursor-pointer"
                >
                  Última/PR: {lastLogLabel}
                </button>
              ) : (
                <>
                  {lastLog && (
                    <button
                      type="button"
                      onClick={handleQuickFillLast}
                      title="Toque para preencher carga e reps da última série"
                      className="min-h-[32px] bg-black hover:border-emerald-800 border border-emerald-950 px-2.5 py-0.5 rounded-full text-emerald-500/85 font-mono transition-colors cursor-pointer"
                    >
                      Última: {lastLogLabel}
                    </button>
                  )}
                  {prLog && (
                    <button
                      type="button"
                      onClick={handleQuickFillPr}
                      title="Toque para preencher carga e reps do seu Recorde Pessoal (PR)"
                      className="min-h-[32px] inline-flex items-center gap-1 bg-black hover:border-amber-700 border border-amber-950 px-2.5 py-0.5 rounded-full text-amber-400/90 font-mono transition-colors cursor-pointer"
                    >
                      <Trophy className="w-3 h-3 flex-shrink-0" />
                      <span>PR: {prLogLabel}</span>
                    </button>
                  )}
                </>
              )}

              {(executionText || noteText) && (
                <button
                  type="button"
                  data-testid="focus-exec-notes-toggle"
                  onClick={() => setInfoOverlay('exec')}
                  className="min-h-[32px] inline-flex items-center gap-1 bg-black hover:border-zinc-700 border border-zinc-800 px-2.5 py-0.5 rounded-full text-zinc-300 font-semibold transition-colors cursor-pointer"
                >
                  <FileText className="w-3 h-3 text-sky-400 flex-shrink-0" />
                  <span>Execução &amp; Nota</span>
                </button>
              )}

              {advancedTechnique && (
                <button
                  type="button"
                  onClick={() => setInfoOverlay('tech')}
                  className="min-h-[32px] inline-flex items-center gap-1 bg-black hover:border-amber-700 border border-amber-950/90 px-2.5 py-0.5 rounded-full text-amber-500/85 max-w-[200px] transition-colors cursor-pointer"
                  title={advancedTechnique}
                >
                  <Zap className="w-3 h-3 text-amber-600 flex-shrink-0" />
                  <span className="truncate">{advancedTechnique}</span>
                  <HelpCircle className="w-3 h-3 text-amber-600/80 flex-shrink-0" />
                </button>
              )}
            </div>
          )}
        </div>

        {/* Registro Rápido True Black em <form> real (preserva #focus-weight, #focus-reps e exatamente 1 submit) */}
        <form
          onSubmit={handleSaveSetInFocus}
          className="w-full bg-black border border-zinc-900 rounded-2xl p-2.5 text-left space-y-2"
        >
          {isTimeBased ? (
            <div className="grid grid-cols-12 gap-2 items-end">
              <div className="col-span-5">
                <label
                  htmlFor="focus-weight"
                  className="text-[11px] text-zinc-500 font-semibold block mb-1"
                >
                  Tempo (seg)
                </label>
                <input
                  id="focus-weight"
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="done"
                  placeholder={lastLog ? `${formatWeightDisplay(lastLog.weight)}` : '30'}
                  value={weight}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => setIsInputFocused(false)}
                  onChange={(e) => setWeight(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-1.5 rounded-xl border border-zinc-800/90 bg-black text-zinc-200 text-base placeholder-zinc-700 focus:border-emerald-700 outline-none"
                />
              </div>

              <div className="col-span-7">
                {swRunning ? (
                  <button
                    type="button"
                    data-testid="focus-vacuum-stop"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={handleStopFocusStopwatch}
                    className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-white font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Square className="w-3.5 h-3.5 fill-current flex-shrink-0" />
                    <span className="truncate font-mono">
                      Parar &amp; Salvar ({formatStopwatchClock(swElapsed)})
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="focus-vacuum-start"
                    onPointerDown={(e) => e.preventDefault()}
                    onClick={handleStartFocusStopwatch}
                    className="w-full min-h-[44px] px-3 py-1.5 rounded-xl bg-black hover:border-emerald-700 border border-emerald-800/80 text-emerald-400 font-extrabold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Play className="w-3.5 h-3.5 fill-current flex-shrink-0" />
                    <span>Começar Cronômetro</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label
                  htmlFor="focus-weight"
                  className="text-[11px] text-zinc-500 font-semibold block mb-1"
                >
                  Carga (kg)
                </label>
                <input
                  id="focus-weight"
                  type="text"
                  inputMode="decimal"
                  enterKeyHint="next"
                  placeholder={lastLog ? `${formatWeightDisplay(lastLog.weight)}` : 'ex: 80'}
                  value={weight}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => setIsInputFocused(false)}
                  onChange={(e) => updateWeight(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      repsInputRef.current?.focus();
                    }
                  }}
                  className="w-full min-h-[44px] px-3 py-1.5 rounded-xl border border-zinc-800/90 bg-black text-zinc-200 text-base placeholder-zinc-700 focus:border-sky-700 outline-none"
                />
              </div>

              <div>
                <label
                  htmlFor="focus-reps"
                  className="text-[11px] text-zinc-500 font-semibold block mb-1"
                >
                  Reps
                </label>
                <input
                  ref={repsInputRef}
                  id="focus-reps"
                  type="text"
                  inputMode="numeric"
                  enterKeyHint="done"
                  placeholder={`ex: ${defaultRepsPlaceholder}`}
                  value={reps}
                  onFocus={() => setIsInputFocused(true)}
                  onBlur={() => setIsInputFocused(false)}
                  onChange={(e) => updateReps(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-1.5 rounded-xl border border-zinc-800/90 bg-black text-zinc-200 text-base placeholder-zinc-700 focus:border-sky-700 outline-none"
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={!canSave}
              onPointerDown={(e) => {
                if (canSave) e.preventDefault();
              }}
              className={`flex-1 min-h-[44px] px-3 py-2 rounded-xl font-bold text-xs sm:text-sm border flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                savedSuccess
                  ? 'bg-black border-emerald-700 text-emerald-400'
                  : 'bg-black border-sky-800/80 hover:border-sky-600 text-sky-400/90 disabled:opacity-30 disabled:cursor-not-allowed'
              }`}
            >
              {savedSuccess ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
              <span>
                {savedSuccess
                  ? pairBalancedNote
                    ? 'Salva • Par equalizado!'
                    : 'Salva • Descansando!'
                  : isPairFirstStep
                  ? (pairContext?.partnerTodaySetsCount ?? 0) > todaySetsCount
                    ? `Salvar #${todaySetsCount + 1} (equalizar par)`
                    : todaySetsCount > 0
                    ? `Salvar #${todaySetsCount + 1} & Ir p/ 2/2`
                    : 'Salvar & Ir p/ 2/2 (0s)'
                  : todaySetsCount > 0
                  ? `Salvar #${todaySetsCount + 1} & Descansar`
                  : 'Salvar & Descansar'}
              </span>
            </button>

            {!isCompleted && onToggleComplete && (
              <button
                type="button"
                onPointerDown={(e) => e.preventDefault()}
                onClick={handleCompleteInFocus}
                aria-label="Concluir exercício e sair do modo foco"
                title="Marcar exercício como concluído"
                className="min-h-[44px] px-3 rounded-xl border border-emerald-900/80 bg-black hover:border-emerald-700 text-emerald-500/85 text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer flex-shrink-0"
              >
                <Check className="w-4 h-4" />
                <span>Concluir</span>
              </button>
            )}
          </div>

          {todaySetsCount > 0 && lastLog && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-emerald-500/80 eco-hide-short">
              <span className="flex items-center gap-1 truncate">
                <CheckCircle2 className="w-3.5 h-3.5 flex-shrink-0" />
                <span className="truncate">
                  Série #{todaySetsCount} registrada ({formatMetricValue(lastLog.weight, isTimeBased)}
                  {!isTimeBased && lastLog.reps ? ` × ${lastLog.reps}` : ''})
                </span>
              </span>
            </div>
          )}
        </form>

        {/* Cronômetro / Transição de Par (mantém -15s, +15s, Iniciar/Pausar e Reiniciar sempre renderizados) */}
        <div
          className={`w-full bg-black border rounded-2xl p-2.5 sm:p-3 select-none ${
            isPairZeroTransition ? 'border-amber-950/90' : 'border-zinc-900'
          }`}
        >
          <div className="w-full h-1 bg-zinc-950 rounded-full overflow-hidden mb-2">
            <div
              className={`h-full transition-all duration-300 ${
                timer.isAlarmRinging || timer.justFinished
                  ? 'bg-emerald-600/80'
                  : isPairZeroTransition
                  ? 'bg-amber-600/35'
                  : 'bg-sky-700/80'
              }`}
              style={{ width: `${isPairZeroTransition ? 100 : progressPct}%` }}
            />
          </div>

          {timer.isAlarmRinging ? (
            <button
              type="button"
              onClick={() => {
                setIsUltraEco(false);
                timer.dismissAlarm();
              }}
              className="w-full min-h-[52px] py-3 px-4 rounded-xl bg-black hover:bg-emerald-950/40 text-emerald-400 font-extrabold text-sm flex items-center justify-center gap-2 border-2 border-emerald-600/80 animate-pulse cursor-pointer"
            >
              <BellOff className="w-5 h-5" />
              PARAR ALARME
            </button>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider truncate ${
                    isPairZeroTransition ? 'text-amber-400/90' : 'text-zinc-500'
                  }`}
                >
                  {isPairZeroTransition ? 'Transição direta p/ 2/2 (0s)' : stage1TimerStatus}
                </span>

                <div className="flex items-center gap-1 -my-1.5 -mr-1.5 flex-shrink-0">
                  {timer.soundEnabled && timer.cycleVolumeLevel && (
                    <button
                      type="button"
                      onClick={timer.cycleVolumeLevel}
                      aria-label={`Alternar volume do alarme (atual: ${volumeLabel})`}
                      className="min-h-[34px] px-2 rounded-lg bg-black border border-zinc-900 hover:border-zinc-700 text-[11px] font-bold text-sky-400/90 cursor-pointer"
                      title="Trocar volume do toque (Baixo / Médio / Alto)"
                    >
                      Vol: {volumeLabel}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={timer.toggleSound}
                    aria-label={timer.soundEnabled ? 'Silenciar alarme' : 'Ativar alarme'}
                    className="min-w-[40px] min-h-[40px] flex items-center justify-center text-zinc-500 hover:text-zinc-300 rounded-xl cursor-pointer"
                  >
                    {timer.soundEnabled ? (
                      <Volume2 className="w-4 h-4 text-sky-400" />
                    ) : (
                      <VolumeX className="w-4 h-4 text-zinc-700" />
                    )}
                  </button>
                </div>
              </div>

              {isPairZeroTransition ? (
                <div
                  data-testid="focus-stage1-pair-info"
                  className="flex items-center gap-3 my-1 py-1"
                >
                  <div className="text-2xl font-mono font-bold tracking-tight text-amber-400/90 flex-shrink-0">
                    {formatTime(effectiveSeconds)}
                  </div>
                  <p className="text-xs text-zinc-400 leading-snug">
                    Sem descanso (0s). Registre{' '}
                    <strong className="text-amber-300">1/2</strong> acima para ir direto ao{' '}
                    <strong className="text-zinc-200">2/2 ({pairContext.partnerName})</strong>.
                  </p>
                </div>
              ) : (
                <>
                  <div
                    className={`text-2xl sm:text-3xl font-mono font-bold tracking-tight my-1 ${
                      timer.justFinished
                        ? 'text-emerald-400/85'
                        : timer.isRunning
                        ? 'text-zinc-200'
                        : 'text-zinc-400'
                    }`}
                  >
                    {formatTime(effectiveSeconds)}
                  </div>

                  {isPairSecondStep &&
                    timer.justFinished &&
                    !timer.isRunning &&
                    pairContext?.onSwitchToPartner && (
                      <button
                        type="button"
                        data-testid="focus-stage1-return-first"
                        onClick={() => handleJumpToPartner(true)}
                        className="w-full min-h-[44px] px-3 py-2 mb-2 rounded-xl bg-black border border-emerald-700/80 hover:border-emerald-500 text-emerald-400 text-xs font-extrabold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-3.5 h-3.5 flex-shrink-0" />
                        <span className="truncate">
                          Próxima série • Voltar p/ 1/2: {pairContext.partnerName}
                        </span>
                      </button>
                    )}

                  <div className="flex items-center justify-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => timer.addSeconds(-15)}
                      aria-label="Subtrair 15 segundos"
                      className="min-w-[44px] min-h-[44px] px-2 rounded-xl bg-black hover:border-zinc-700 border border-zinc-900 text-zinc-400 text-xs font-bold flex items-center justify-center gap-0.5 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                      <span>15s</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => timer.addSeconds(15)}
                      aria-label="Adicionar 15 segundos"
                      className="min-w-[44px] min-h-[44px] px-2 rounded-xl bg-black hover:border-zinc-700 border border-zinc-900 text-zinc-400 text-xs font-bold flex items-center justify-center gap-0.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>15s</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        if (!timer.isRunning && timer.secondsLeft === 0) {
                          timer.startTimer(restSeconds || 60, false, displayName);
                        } else {
                          timer.togglePlayPause();
                        }
                      }}
                      className={`flex-1 min-h-[44px] px-3 rounded-xl font-bold text-xs bg-black border flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        timer.isRunning
                          ? 'border-amber-900/80 text-amber-500/90 hover:border-amber-700'
                          : 'border-sky-900/80 text-sky-400/90 hover:border-sky-700'
                      }`}
                    >
                      {timer.isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      <span>{timer.isRunning ? 'Pausar' : 'Iniciar'}</span>
                    </button>

                    <button
                      type="button"
                      onClick={timer.resetTimer}
                      aria-label="Reiniciar cronômetro"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl bg-black hover:border-zinc-700 border border-zinc-900 text-zinc-500 cursor-pointer"
                    >
                      <RotateCcw className="w-4 h-4" />
                    </button>
                  </div>

                  {isPairSecondStep && !timer.justFinished && pairContext?.onSwitchToPartner && (
                    <button
                      type="button"
                      data-testid="focus-stage1-back-first"
                      onClick={() => handleJumpToPartner(true)}
                      className="w-full min-h-[44px] mt-1.5 px-3 py-1.5 rounded-xl bg-black border border-zinc-800 hover:border-amber-700/80 text-zinc-400 hover:text-amber-300 text-xs font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <ArrowLeft className="w-3.5 h-3.5 flex-shrink-0" />
                      <span className="truncate">
                        Voltar p/ 1/2 ({pairContext.partnerName})
                      </span>
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </div>
      </div>

      {/* Botão explícito de saída ancorado no rodapé */}
      <div className="w-full max-w-sm mt-1 flex-shrink-0">
        <button
          type="button"
          onClick={() => onExit(false)}
          className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-black hover:border-zinc-700 border border-zinc-900 text-zinc-400 text-sm font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Sair do Modo Foco</span>
        </button>
      </div>

      {/* Overlay Interno True Black (Execução & Nota / Técnica Avançada) — evita expandir ou criar scroll no Stage 1 */}
      {infoOverlay && (
        <div
          data-testid="focus-info-overlay"
          onClick={() => setInfoOverlay(null)}
          className="fixed inset-0 z-[60] bg-black/95 flex items-end sm:items-center justify-center p-4 ui-fade-in"
          role="dialog"
          aria-modal="true"
          aria-label={infoOverlay === 'tech' ? 'Detalhes da Técnica Avançada' : 'Execução e Observação'}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-black border border-zinc-800 rounded-2xl p-4 space-y-3 max-h-[85dvh] overflow-y-auto"
          >
            <div className="flex items-center justify-between gap-2 border-b border-zinc-800 pb-2.5">
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-sky-400 block">
                  {infoOverlay === 'tech' ? 'Técnica Avançada' : 'Execução & Nota'}
                </span>
                <h3 className="text-sm font-bold text-zinc-100 truncate">{displayName}</h3>
              </div>
              <button
                type="button"
                onClick={() => setInfoOverlay(null)}
                aria-label="Fechar detalhes do exercício"
                className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {infoOverlay === 'tech' && (
              <div className="space-y-2.5 text-xs">
                {advancedTechnique && (
                  <div className="p-2.5 rounded-xl bg-zinc-950 border border-amber-950/80 text-amber-400 font-bold flex items-center gap-2">
                    <Zap className="w-4 h-4 flex-shrink-0" />
                    <span>{advancedTechnique}</span>
                  </div>
                )}
                {techniqueMatches.length > 0 ? (
                  techniqueMatches.map((entry) => (
                    <div
                      key={entry.id}
                      className="p-2.5 rounded-xl bg-zinc-950 border border-zinc-800 space-y-1"
                    >
                      <div className="font-bold text-amber-400">{entry.term}</div>
                      <p className="text-zinc-300 leading-relaxed">{entry.desc || entry.shortDesc}</p>
                    </div>
                  ))
                ) : (
                  <p className="text-zinc-400 leading-relaxed">
                    Execute a técnica prescrita mantendo cadência controlada ({cadence || 'Livre'}).
                  </p>
                )}
              </div>
            )}

            {infoOverlay === 'exec' && (
              <div className="space-y-2.5 text-xs">
                {muscleSpec && (
                  <div className="text-zinc-400 font-semibold">{muscleSpec}</div>
                )}
                {executionText && (
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-200 leading-relaxed">
                    <strong className="text-white block mb-1">Modo de execução:</strong>
                    {executionText}
                  </div>
                )}
                {noteText && (
                  <div className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 border-l-2 border-l-sky-500 text-zinc-300 italic leading-relaxed">
                    <strong className="not-italic text-zinc-200 block mb-1">Observação:</strong>
                    {noteText}
                  </div>
                )}
              </div>
            )}

            <button
              type="button"
              onClick={() => setInfoOverlay(null)}
              className="w-full min-h-[44px] rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-zinc-200 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar ao Exercício</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function FocusScreensaver(props) {
  const { isOpen, exercise, timer, onExit, sexo = 'M' } = props;
  const isFemale = String(sexo || 'M').trim().toUpperCase() === 'F';
  const [isUltraEco, setIsUltraEco] = useState(false);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const [isStopwatchRunning, setIsStopwatchRunning] = useState(false);
  const [infoOverlay, setInfoOverlay] = useState(null);

  const wakeLockRef = useRef(null);
  const graceTimeoutRef = useRef(null);
  const [draftByExercise, setDraftByExercise] = useState({});

  // Trava o scroll da tela principal enquanto o Modo Foco está aberto
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  // Auto-Dim em 2 estágios (12s sem toque, sem input focado, sem cronômetro isométrico ativo e sem overlay -> Ultra Eco OLED)
  useEffect(() => {
    if (!isOpen || isUltraEco || isInputFocused || isStopwatchRunning || infoOverlay || timer.isAlarmRinging) return;

    let idleId = null;
    const armIdleTimer = () => {
      if (idleId) clearTimeout(idleId);
      idleId = setTimeout(() => {
        setIsUltraEco(true);
      }, ULTRA_ECO_IDLE_MS);
    };

    const events = ['pointerdown', 'keydown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, armIdleTimer, { passive: true }));
    window.addEventListener('scroll', armIdleTimer, { capture: true, passive: true });
    armIdleTimer();

    return () => {
      if (idleId) clearTimeout(idleId);
      events.forEach((ev) => window.removeEventListener(ev, armIdleTimer));
      window.removeEventListener('scroll', armIdleTimer, { capture: true });
    };
  }, [isOpen, isUltraEco, isInputFocused, isStopwatchRunning, infoOverlay, timer.isAlarmRinging]);

  // WakeLock conservador (persiste sem remount ao alternar 1/2 <-> 2/2 — R7/R8)
  useEffect(() => {
    const releaseWakeLock = () => {
      if (graceTimeoutRef.current) {
        clearTimeout(graceTimeoutRef.current);
        graceTimeoutRef.current = null;
      }
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };

    if (!isOpen) {
      releaseWakeLock();
      return;
    }

    const requestWakeLock = async () => {
      try {
        if ('wakeLock' in navigator && !wakeLockRef.current) {
          wakeLockRef.current = await navigator.wakeLock.request('screen');
          wakeLockRef.current.addEventListener('release', () => {
            wakeLockRef.current = null;
          });
        }
      } catch {
        // Fallback silencioso
      }
    };

    const isActiveNeed = timer.isRunning || timer.isAlarmRinging;

    if (isActiveNeed) {
      if (graceTimeoutRef.current) {
        clearTimeout(graceTimeoutRef.current);
        graceTimeoutRef.current = null;
      }
      requestWakeLock();
    } else {
      requestWakeLock();
      if (!graceTimeoutRef.current) {
        graceTimeoutRef.current = setTimeout(() => {
          releaseWakeLock();
        }, WAKELOCK_IDLE_RELEASE_MS);
      }
    }

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && (timer.isRunning || timer.isAlarmRinging)) {
        requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      if (!isOpen) releaseWakeLock();
    };
  }, [isOpen, timer.isRunning, timer.isAlarmRinging]);

  // Liberação garantida ao desmontar
  useEffect(() => {
    return () => {
      if (graceTimeoutRef.current) clearTimeout(graceTimeoutRef.current);
      if (wakeLockRef.current) {
        wakeLockRef.current.release().catch(() => {});
        wakeLockRef.current = null;
      }
    };
  }, []);

  // ESC fecha o overlay interno primeiro antes de sair do Modo Foco
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e) => {
      if (e.key === 'Escape') {
        if (infoOverlay) {
          setInfoOverlay(null);
        } else {
          onExit(false);
        }
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, infoOverlay, onExit]);

  if (!isOpen || !exercise) return null;

  return (
    <FocusScreensaverContent
      key={exercise['Exercício']}
      {...props}
      isFemale={isFemale}
      isUltraEco={isUltraEco}
      setIsUltraEco={setIsUltraEco}
      setIsInputFocused={setIsInputFocused}
      setIsStopwatchRunning={setIsStopwatchRunning}
      infoOverlay={infoOverlay}
      setInfoOverlay={setInfoOverlay}
      initialDraft={draftByExercise[exercise['Exercício'] || ''] || null}
      onDraftChange={(exKey, nextDraft) => {
        if (!exKey) return;
        setDraftByExercise((prev) => {
          const next = { ...prev };
          if (!nextDraft) {
            delete next[exKey];
          } else {
            next[exKey] = nextDraft;
          }
          return next;
        });
      }}
    />
  );
}
