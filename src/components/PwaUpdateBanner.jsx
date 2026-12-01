import React from 'react';
import { RefreshCw, X } from 'lucide-react';

export default function PwaUpdateBanner({ pwaUpdate, className = '' }) {
  if (!pwaUpdate?.hasPwaUpdate || pwaUpdate?.isBannerDismissed) {
    return null;
  }

  const versionTag = pwaUpdate.latestShortVersion || '';

  return (
    <div
      data-testid="pwa-update-banner"
      role="status"
      aria-live="polite"
      className={`w-full bg-emerald-950/45 border border-emerald-700/70 rounded-2xl p-3 flex items-center justify-between gap-2.5 shadow-lg ui-fade-in ${className}`}
    >
      <div className="flex items-center gap-2.5 min-w-0 flex-1">
        <div className="w-8 h-8 rounded-xl bg-emerald-900/60 border border-emerald-700/60 text-emerald-300 flex items-center justify-center flex-shrink-0">
          <RefreshCw className={`w-4 h-4 ${pwaUpdate.isUpdating ? 'animate-spin' : ''}`} />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-extrabold text-white leading-tight flex items-center gap-1.5 flex-wrap">
            <span>Nova versão disponível</span>
            {versionTag && (
              <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-emerald-900/70 text-emerald-200 border border-emerald-700/60">
                {versionTag}
              </span>
            )}
          </div>
          <p className="text-[11px] text-zinc-300 truncate mt-0.5">
            Atualize agora sem perder seus treinos e PRs
          </p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 flex-shrink-0">
        <button
          type="button"
          data-testid="pwa-update-banner-cta"
          onClick={pwaUpdate.applyUpdate}
          disabled={pwaUpdate.isUpdating}
          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-extrabold transition-colors cursor-pointer"
        >
          {pwaUpdate.isUpdating ? 'Atualizando...' : 'Atualizar'}
        </button>

        <button
          type="button"
          onClick={pwaUpdate.dismissBanner}
          aria-label="Dispensar aviso de atualização"
          className="min-w-[36px] min-h-[36px] rounded-xl bg-black/60 hover:bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          title="Dispensar por agora"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
