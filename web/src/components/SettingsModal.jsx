import React, { useState, useEffect } from 'react';
import {
  X,
  Lock,
  Unlock,
  Shield,
  Info,
  AlertTriangle,
  Download,
} from 'lucide-react';
import {
  getActivePasscode,
  setLocalPasscode,
  lockSession,
} from './PasscodeGate';

export function SettingsModal({
  open,
  onClose,
  meta,
  onLockChanged,
  canInstallPwa,
  onInstallPwa,
}) {
  const [codeInput, setCodeInput] = useState('');
  const [savedNotice, setSavedNotice] = useState('');
  const envCode = String(import.meta.env.VITE_ACCESS_CODE || '').trim();
  const activeCode = getActivePasscode();

  useEffect(() => {
    if (open) {
      const localCode =
        typeof window !== 'undefined'
          ? window.localStorage.getItem('dragon_radar_custom_code') || ''
          : '';
      setCodeInput(localCode);
      setSavedNotice('');
    }
  }, [open]);

  if (!open) return null;

  const handleSave = (e) => {
    e.preventDefault();
    setLocalPasscode(codeInput);
    setSavedNotice(codeInput.trim() ? '已启用本地口令保护' : '已清除本地口令');
    onLockChanged?.();
  };

  const handleLockNow = () => {
    lockSession();
    onClose();
    onLockChanged?.();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-md rounded-t-2xl sm:rounded-2xl bg-[#111827] border-t sm:border border-white/10 p-5 pb-7 sm:pb-5 shadow-2xl max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-red-400" />
            <h2 className="text-base font-bold text-slate-100">终端设置与数据源</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-200 hover:bg-slate-800 transition-colors"
            aria-label="关闭"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Data Metadata */}
        <div className="rounded-xl bg-[#0b0f19] border border-white/[0.06] p-3.5 mb-4 space-y-2 text-xs">
          <div className="flex items-center gap-1.5 text-slate-300 font-medium mb-1">
            <Info className="w-3.5 h-3.5 text-slate-400" />
            <span>当前数据状态</span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>交易日</span>
            <span className="text-slate-200 tabular-nums">
              {meta?.trade_date || '--'}
            </span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>运行模式</span>
            <span className="text-slate-200">{meta?.mode || '--'}</span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>数据来源</span>
            <span className="text-slate-200 truncate max-w-[200px]">
              {meta?.source || '--'}
            </span>
          </div>
          <div className="flex justify-between text-slate-400">
            <span>更新时间</span>
            <span className="text-slate-200 tabular-nums">
              {meta?.updated_at || '--'}
            </span>
          </div>
          {Array.isArray(meta?.warnings) && meta.warnings.length > 0 && (
            <div className="pt-2 mt-2 border-t border-white/[0.06] space-y-1">
              {meta.warnings.map((w, idx) => (
                <div
                  key={idx}
                  className="flex items-start gap-1.5 text-amber-400/90 leading-relaxed"
                >
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* PWA Install Button (Android Chrome beforeinstallprompt) */}
        {canInstallPwa && (
          <div className="mb-4">
            <button
              type="button"
              onClick={onInstallPwa}
              className="w-full py-2.5 px-3.5 rounded-xl bg-red-500/15 hover:bg-red-500/25 border border-red-500/40 text-red-300 text-xs font-semibold flex items-center justify-center gap-2 transition-colors"
            >
              <Download className="w-4 h-4" />
              <span>安装到桌面（独立 App 体验）</span>
            </button>
          </div>
        )}

        {/* Passcode Settings */}
        <form onSubmit={handleSave} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              本地访问口令（可选）
            </label>
            <p className="text-[11px] text-slate-400 mb-2 leading-relaxed">
              留空则默认免密直接打开。设置后仅保存在本设备浏览器中。
              {envCode ? '（当前构建已内置默认访问口令）' : ''}
            </p>
            <input
              type="text"
              value={codeInput}
              onChange={(e) => {
                setCodeInput(e.target.value);
                setSavedNotice('');
              }}
              placeholder="输入自定义数字或文本口令，留空取消"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0f19] border border-slate-700/80 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-red-500/70"
            />
          </div>

          {savedNotice && (
            <div className="text-xs text-emerald-400">{savedNotice}</div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="submit"
              className="flex-1 py-2.5 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors flex items-center justify-center gap-1.5"
            >
              <Unlock className="w-3.5 h-3.5" />
              <span>保存口令设置</span>
            </button>
            {activeCode && (
              <button
                type="button"
                onClick={handleLockNow}
                className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors flex items-center justify-center gap-1.5"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>立即锁定</span>
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
