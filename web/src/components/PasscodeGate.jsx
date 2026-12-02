import React, { useState, useEffect } from 'react';
import { Lock, Radar, ShieldCheck, AlertCircle } from 'lucide-react';

const CUSTOM_CODE_KEY = 'dragon_radar_custom_code';
const UNLOCKED_KEY = 'dragon_radar_unlocked_code';

export function getActivePasscode() {
  const localCode =
    typeof window !== 'undefined'
      ? (window.localStorage.getItem(CUSTOM_CODE_KEY) || '').trim()
      : '';
  if (localCode) return localCode;
  const envCode = String(import.meta.env.VITE_ACCESS_CODE || '').trim();
  return envCode;
}

export function setLocalPasscode(code) {
  if (typeof window === 'undefined') return;
  const cleaned = String(code || '').trim();
  if (cleaned) {
    window.localStorage.setItem(CUSTOM_CODE_KEY, cleaned);
    window.localStorage.setItem(UNLOCKED_KEY, cleaned);
  } else {
    window.localStorage.removeItem(CUSTOM_CODE_KEY);
    window.localStorage.removeItem(UNLOCKED_KEY);
  }
}

export function lockSession() {
  if (typeof window === 'undefined') return;
  window.localStorage.removeItem(UNLOCKED_KEY);
}

export function PasscodeGate({ children, lockTrigger }) {
  const [activeCode, setActiveCode] = useState(() => getActivePasscode());
  const [unlocked, setUnlocked] = useState(() => {
    const code = getActivePasscode();
    if (!code) return true;
    return window.localStorage.getItem(UNLOCKED_KEY) === code;
  });
  const [input, setInput] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const code = getActivePasscode();
    setActiveCode(code);
    if (!code) {
      setUnlocked(true);
    } else {
      setUnlocked(window.localStorage.getItem(UNLOCKED_KEY) === code);
    }
  }, [lockTrigger]);

  if (!activeCode || unlocked) {
    return children;
  }

  const handleSubmit = (e) => {
    e.preventDefault();
    if (input.trim() === activeCode) {
      window.localStorage.setItem(UNLOCKED_KEY, activeCode);
      setUnlocked(true);
      setError('');
      setInput('');
    } else {
      setError('口令不正确，请重新输入');
    }
  };

  return (
    <div className="min-h-screen bg-[#0b0f19] text-slate-100 flex items-center justify-center p-5">
      <div className="w-full max-w-sm rounded-2xl bg-[#111827] border border-white/[0.08] p-6 shadow-2xl">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-red-500/15 border border-red-500/30 flex items-center justify-center mb-3">
            <Radar className="w-6 h-6 text-red-500" />
          </div>
          <h1 className="text-lg font-bold tracking-tight text-slate-100">
            龙头雷达 · 战法3.0
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            私人终端已开启访问保护
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs text-slate-400 mb-1.5">
              访问口令
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                inputMode="text"
                autoFocus
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  if (error) setError('');
                }}
                placeholder="输入数字或文本口令"
                className="w-full pl-10 pr-4 py-3 rounded-xl bg-[#0b0f19] border border-slate-700/80 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-red-500/70 transition-colors"
              />
            </div>
            {error && (
              <div className="flex items-center gap-1.5 text-xs text-red-400 mt-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{error}</span>
              </div>
            )}
          </div>

          <button
            type="submit"
            className="w-full py-3 rounded-xl bg-red-600 hover:bg-red-500 active:scale-[0.99] text-white text-sm font-semibold transition-all flex items-center justify-center gap-2 shadow-lg shadow-red-900/30"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>解锁进入终端</span>
          </button>
        </form>
      </div>
    </div>
  );
}
