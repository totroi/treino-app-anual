import React, { useState, useRef, useEffect } from 'react';
import { Save, History, CheckCircle2, Check, Play, Square, RotateCcw } from 'lucide-react';
import {
  formatWeightDisplay,
  parsePtBrNumber,
  formatStopwatchClock,
  computeStopwatchElapsedSec
} from '../utils/numberFormat';
import { unlockTimerAudio } from '../utils/timerAudio';

export default function ExerciseLogForm({
  exerciseId,
  isTimeBased = false,
  weight,
  reps,
  onWeightChange,
  onRepsChange,
  lastLog,
  defaultRepsPlaceholder,
  todaySetsCount,
  historyCount,
  showHistory,
  onSaveSet,
  onToggleComplete,
  onToggleHistory
}) {
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [swRunning, setSwRunning] = useState(false);
  const [swElapsed, setSwElapsed] = useState(0);
  const timeoutRef = useRef(null);
  const swStartRef = useRef(null);
  const repsInputRef = useRef(null);

  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  useEffect(() => {
    if (!swRunning) return undefined;
    const id = setInterval(() => {
      if (swStartRef.current) {
        setSwElapsed(Math.max(0, Math.floor((Date.now() - swStartRef.current) / 1000)));
      }
    }, 200);
    return () => clearInterval(id);
  }, [swRunning]);

  const canSave = !Number.isNaN(parsePtBrNumber(weight));

  const triggerSavedFeedback = () => {
    setSavedSuccess(true);
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    timeoutRef.current = setTimeout(() => setSavedSuccess(false), 1800);
  };

  const handleSave = (e) => {
    e.stopPropagation();
    if (!canSave) return;
    onSaveSet();
    triggerSavedFeedback();
  };

  const handleStartStopwatch = (e) => {
    e.stopPropagation();
    unlockTimerAudio();
    swStartRef.current = Date.now();
    setSwElapsed(0);
    setSwRunning(true);
  };

  const handleStopAndRecordStopwatch = (e) => {
    e.stopPropagation();
    const secs = computeStopwatchElapsedSec(swStartRef.current, swElapsed);
    swStartRef.current = null;
    setSwRunning(false);
    setSwElapsed(secs);
    onWeightChange(String(secs));
    onSaveSet(String(secs), { forceStartRestTimer: true });
    triggerSavedFeedback();
  };

  const handleResetStopwatch = (e) => {
    e.stopPropagation();
    swStartRef.current = null;
    setSwRunning(false);
    setSwElapsed(0);
  };

  return (
    <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
      {isTimeBased ? (
        <div className="space-y-2.5">
          {/* Cronômetro Progressivo Isométrico (Stomach Vacuum) */}
          <div className="bg-black border border-zinc-800 rounded-xl p-2.5 flex items-center justify-between gap-2.5">
            <div className="min-w-0">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400 block">
                Cronômetro Progressivo
              </span>
              <div
                data-testid="vacuum-stopwatch-display"
                className={`text-2xl font-mono font-extrabold tracking-tight leading-none mt-1 ${
                  swRunning ? 'text-emerald-400' : 'text-white'
                }`}
              >
                {formatStopwatchClock(swElapsed)}
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-shrink-0">
              {swRunning ? (
                <button
                  type="button"
                  data-testid="vacuum-stopwatch-stop"
                  onClick={handleStopAndRecordStopwatch}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>Parar e Registrar</span>
                </button>
              ) : (
                <button
                  type="button"
                  data-testid="vacuum-stopwatch-start"
                  onClick={handleStartStopwatch}
                  className="min-h-[44px] px-3.5 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-emerald-700/70 text-emerald-300 text-xs sm:text-sm font-extrabold flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>Começar</span>
                </button>
              )}

              {(swRunning || swElapsed > 0) && (
                <button
                  type="button"
                  onClick={handleResetStopwatch}
                  aria-label="Zerar cronômetro progressivo"
                  title="Zerar sem registrar"
                  className="min-w-[44px] min-h-[44px] rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {/* Campo manual em segundos */}
          <div>
            <label
              htmlFor={`weight-${exerciseId}`}
              className="text-xs text-zinc-400 mb-1 block font-semibold"
            >
              Tempo manual (seg)
            </label>
            <input
              id={`weight-${exerciseId}`}
              type="text"
              inputMode="numeric"
              enterKeyHint="done"
              placeholder={
                lastLog
                  ? `Última: ${formatWeightDisplay(lastLog.weight)}s`
                  : `ex: ${defaultRepsPlaceholder || '30'}`
              }
              value={weight}
              onChange={(e) => onWeightChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSave(e);
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-zinc-700 bg-black text-white text-base placeholder-zinc-500 focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>
        </div>
      ) : (
        /* Linha 1: Inputs >= 16px (text-base) com suporte a vírgula pt-BR */
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <label
              htmlFor={`weight-${exerciseId}`}
              className="text-xs text-zinc-400 mb-1 block font-semibold"
            >
              Carga (kg)
            </label>
            <input
              id={`weight-${exerciseId}`}
              type="text"
              inputMode="decimal"
              enterKeyHint="next"
              placeholder={lastLog ? `Última: ${formatWeightDisplay(lastLog.weight)}kg` : 'ex: 20,5'}
              value={weight}
              onChange={(e) => onWeightChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  repsInputRef.current?.focus();
                }
              }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-zinc-700 bg-black text-white text-base placeholder-zinc-500 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>

          <div>
            <label
              htmlFor={`reps-${exerciseId}`}
              className="text-xs text-zinc-400 mb-1 block font-semibold"
            >
              Reps
            </label>
            <input
              ref={repsInputRef}
              id={`reps-${exerciseId}`}
              type="text"
              inputMode="numeric"
              enterKeyHint="done"
              placeholder={`ex: ${defaultRepsPlaceholder}`}
              value={reps}
              onChange={(e) => onRepsChange(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') handleSave(e); }}
              className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-zinc-700 bg-black text-white text-base placeholder-zinc-500 focus:ring-2 focus:ring-blue-500 outline-none"
            />
          </div>
        </div>
      )}

      {/* Linha 2: Ações desacopladas (>= 44px) — Salvar Série (mantém aberto) | Concluir | Histórico */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={!canSave}
          className={`flex-1 min-h-[44px] px-3 py-2 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
            savedSuccess
              ? 'bg-emerald-600 text-white'
              : 'bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 disabled:cursor-not-allowed'
          }`}
        >
          {savedSuccess ? <CheckCircle2 className="w-4 h-4" /> : <Save className="w-4 h-4" />}
          <span>
            {savedSuccess
              ? 'Série Salva!'
              : todaySetsCount > 0
              ? `Salvar Série #${todaySetsCount + 1}`
              : 'Salvar Série'}
          </span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleComplete();
          }}
          aria-label="Concluir exercício"
          title="Marcar exercício como concluído"
          className="min-h-[44px] px-3 rounded-xl border border-emerald-800/80 bg-emerald-950/50 hover:bg-emerald-900/70 text-emerald-300 hover:text-white text-xs font-bold flex items-center justify-center gap-1 transition-colors cursor-pointer flex-shrink-0"
        >
          <Check className="w-4 h-4" />
          <span>Concluir</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleHistory();
          }}
          aria-label="Ver histórico de cargas"
          aria-expanded={showHistory}
          title="Ver histórico de cargas"
          className={`min-w-[44px] min-h-[44px] px-2.5 rounded-xl border flex items-center justify-center transition-all relative cursor-pointer flex-shrink-0 ${
            showHistory
              ? 'bg-blue-950/60 border-blue-500/80 text-blue-300'
              : 'border-zinc-700 text-zinc-300 hover:bg-zinc-900 hover:text-white'
          }`}
        >
          <History className="w-5 h-5" />
          {historyCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 bg-blue-600 text-white text-[0.65rem] font-extrabold min-w-[18px] h-[18px] px-1 rounded-full flex items-center justify-center">
              {historyCount > 9 ? '9+' : historyCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
}
