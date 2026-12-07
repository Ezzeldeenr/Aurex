import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Sparkles, Send, CheckCircle2, Mic, MicOff, ArrowLeftRight, Zap } from 'lucide-react';
import { parseArabicTransaction, parseArabicTransfer } from '../lib/arabicNlp';
import { formatMoney, getCategoryMeta, Transaction, Wallet } from '../types';

interface QuickAddBarProps {
  currency: string;
  wallets?: Wallet[];
  onAdd: (tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
  onTransfer?: (fromId: number, toId: number, amount: number, note?: string) => Promise<void>;
}

const EXAMPLES = [
  'صرفت 180 جنيه مطعم',
  'سحبت 2000 من البنك للكاش',
  'حولت 500 من إنستا باي لفودافون كاش',
  'قبضت 5000 مشروع فريلانس',
];

interface SpeechRecognitionEventLike {
  results: ArrayLike<{
    isFinal?: boolean;
    [index: number]: { transcript: string };
  }>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  continuous?: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

export const QuickAddBar: React.FC<QuickAddBarProps> = ({
  currency,
  wallets = [],
  onAdd,
  onTransfer,
}) => {
  const [text, setText] = useState('');
  const [selectedWalletId, setSelectedWalletId] = useState<string>('');
  const [saving, setSaving] = useState(false);
  const [flashMsg, setFlashMsg] = useState('');
  const [listening, setListening] = useState(false);
  const [voiceError, setVoiceError] = useState('');
  const [usedVoice, setUsedVoice] = useState(false);
  const [autoSaveVoice, setAutoSaveVoice] = useState(
    () => localStorage.getItem('aurex_voice_autosave') === '1'
  );
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const silenceTimerRef = useRef<number | null>(null);
  const latestTextRef = useRef('');

  const parsedTransfer = useMemo(() => parseArabicTransfer(text, wallets), [text, wallets]);
  const parsed = useMemo(() => (parsedTransfer ? null : parseArabicTransaction(text)), [text, parsedTransfer]);

  const executeText = useCallback(
    async (raw: string, isVoice: boolean) => {
      if (saving) return;
      const tr = parseArabicTransfer(raw, wallets);
      const tx = tr ? null : parseArabicTransaction(raw);
      if (!tr && !tx) return;

      setSaving(true);
      try {
        if (tr && onTransfer) {
          await onTransfer(tr.fromWalletId, tr.toWalletId, tr.amount, tr.description);
          setFlashMsg(`تم تحويل ${formatMoney(tr.amount, currency)} من ${tr.fromWalletName} إلى ${tr.toWalletName} ✓`);
        } else if (tx) {
          await onAdd({
            wallet_id: selectedWalletId ? Number(selectedWalletId) : undefined,
            type: tx.type,
            amount: tx.amount,
            category: tx.category,
            description: tx.description,
            date: tx.date,
            source: isVoice ? 'voice' : 'nlp',
          });
          setFlashMsg('تم التسجيل فوراً ✓');
        }
        setText('');
        latestTextRef.current = '';
        setUsedVoice(false);
        setTimeout(() => setFlashMsg(''), 2800);
      } finally {
        setSaving(false);
      }
    },
    [saving, wallets, onTransfer, onAdd, selectedWalletId, currency]
  );

  // Wire native Android inline SpeechRecognizer callbacks (zero external recorder popup!)
  useEffect(() => {
    const win = window as unknown as {
      __aurexVoiceResult?: (transcript: string, isFinal: boolean) => void;
      __aurexVoiceError?: (msg: string) => void;
      __aurexVoiceEnd?: () => void;
    };
    win.__aurexVoiceResult = (transcript: string, isFinal: boolean) => {
      setText(transcript);
      latestTextRef.current = transcript;
      setUsedVoice(true);
      if (isFinal) {
        setListening(false);
        if (autoSaveVoice && transcript.trim()) {
          executeText(transcript, true);
        }
      }
    };
    win.__aurexVoiceError = (msg: string) => {
      setListening(false);
      setVoiceError(msg);
    };
    win.__aurexVoiceEnd = () => {
      setListening(false);
      if (autoSaveVoice && latestTextRef.current.trim()) {
        executeText(latestTextRef.current, true);
      }
    };
    return () => {
      win.__aurexVoiceResult = undefined;
      win.__aurexVoiceError = undefined;
      win.__aurexVoiceEnd = undefined;
    };
  }, [autoSaveVoice, executeText]);

  const clearSilenceTimer = () => {
    if (silenceTimerRef.current) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  };

  const toggleVoice = () => {
    setVoiceError('');
    const nativeBridge = (
      window as unknown as {
        AurexNativeWidget?: { startInlineVoice?: () => void; stopInlineVoice?: () => void };
      }
    ).AurexNativeWidget;

    // 1. Native Android Inline SpeechRecognizer (instant, offline-preferred, NO external recorder!)
    if (nativeBridge?.startInlineVoice) {
      if (listening) {
        nativeBridge.stopInlineVoice?.();
        setListening(false);
        return;
      }
      setListening(true);
      latestTextRef.current = '';
      nativeBridge.startInlineVoice();
      return;
    }

    // 2. Web / iOS Safari / Desktop: Fast streaming interimResults + 1.2s smart silence stop
    if (listening && recognitionRef.current) {
      clearSilenceTimer();
      recognitionRef.current.stop();
      setListening(false);
      return;
    }

    const w = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SpeechRec = w.SpeechRecognition || w.webkitSpeechRecognition;
    if (!SpeechRec) {
      setVoiceError('استخدم زر الميكروفون في كيبورد الموبايل للإملاء الصوتي الفوري بدون إنترنت.');
      return;
    }

    const rec = new SpeechRec();
    rec.lang = 'ar-EG';
    rec.interimResults = true;
    rec.continuous = false;
    rec.maxAlternatives = 1;

    rec.onresult = (event) => {
      let combined = '';
      for (let i = 0; i < event.results.length; i++) {
        combined += event.results[i]?.[0]?.transcript || '';
      }
      if (combined.trim()) {
        setText(combined.trim());
        latestTextRef.current = combined.trim();
        setUsedVoice(true);

        // Smart silence stop: 1.2s after speaking once a valid amount is heard!
        clearSilenceTimer();
        silenceTimerRef.current = window.setTimeout(() => {
          try {
            rec.stop();
          } catch {
            // ignore
          }
        }, 1200);
      }
    };
    rec.onerror = () => {
      clearSilenceTimer();
      setListening(false);
      setVoiceError('تأكد من السماح بالميكروفون أو استخدم ميكروفون الكيبورد.');
    };
    rec.onend = () => {
      clearSilenceTimer();
      setListening(false);
      if (autoSaveVoice && latestTextRef.current.trim()) {
        executeText(latestTextRef.current, true);
      }
    };

    recognitionRef.current = rec;
    latestTextRef.current = '';
    setListening(true);
    rec.start();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await executeText(text, usedVoice);
  };

  return (
    <div className="bg-gradient-to-l from-emerald-950/60 via-slate-900 to-slate-900 border border-emerald-500/25 rounded-2xl p-4 shadow-xl shadow-emerald-950/20">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
        <div className="flex items-center gap-2 text-emerald-400 text-xs sm:text-sm font-bold">
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>إدخال فوري بالصوت أو الكلام (مصروف • دخل • تحويل بين المحافظ)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-300 cursor-pointer bg-slate-950/70 border border-slate-800 px-2.5 py-1 rounded-lg">
            <input
              type="checkbox"
              checked={autoSaveVoice}
              onChange={(e) => {
                setAutoSaveVoice(e.target.checked);
                localStorage.setItem('aurex_voice_autosave', e.target.checked ? '1' : '0');
              }}
              className="w-3.5 h-3.5 accent-amber-500 rounded"
            />
            <Zap className="w-3 h-3" />
            <span>حفظ صوتي فوري</span>
          </label>
          {wallets.length > 0 && !parsedTransfer && (
            <select
              value={selectedWalletId}
              onChange={(e) => setSelectedWalletId(e.target.value)}
              className="bg-slate-950/90 border border-slate-700/80 rounded-lg px-2.5 py-1 text-xs text-slate-200 outline-none"
              title="اختر المحفظة"
            >
              <option value="">المحفظة الافتراضية</option>
              {wallets.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>
          )}
          {flashMsg && (
            <span className="inline-flex items-center gap-1 text-xs text-emerald-400 font-bold">
              <CheckCircle2 className="w-4 h-4" />
              {flashMsg}
            </span>
          )}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="flex gap-2">
        <button
          type="button"
          onClick={toggleVoice}
          title={listening ? 'إيقاف الاستماع' : 'تحدث بالصوت فوراً'}
          className={`px-3.5 py-3 rounded-xl font-bold text-sm flex items-center justify-center gap-1.5 transition shrink-0 ${
            listening
              ? 'bg-rose-500 text-white animate-pulse shadow-lg shadow-rose-500/30'
              : 'bg-slate-800 hover:bg-slate-700 text-emerald-400 border border-slate-700'
          }`}
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          <span className="hidden sm:inline text-xs">{listening ? 'أستمع...' : 'صوت'}</span>
        </button>

        <input
          type="text"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            latestTextRef.current = e.target.value;
            setUsedVoice(false);
          }}
          placeholder={
            listening
              ? 'تحدث الآن... مثال: "سحبت 2000 من البنك للكاش" أو "صرفت 150 بنزين"'
              : 'اكتب أو اتكلم: "سحبت 2000 من البنك للكاش" أو "صرفت 200 سوبر ماركت"...'
          }
          className="flex-1 min-w-0 bg-slate-950/90 border border-slate-700/80 focus:border-emerald-500 rounded-xl px-3.5 py-3 text-sm text-white placeholder-slate-500 outline-none transition"
        />

        <button
          type="submit"
          disabled={(!parsed && !parsedTransfer) || saving}
          className="px-4 sm:px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-slate-950 font-extrabold text-sm flex items-center gap-1.5 transition shrink-0"
        >
          <Send className="w-4 h-4" />
          <span className="hidden sm:inline">{parsedTransfer ? 'تحويل' : 'تسجيل'}</span>
        </button>
      </form>

      {voiceError && <p className="mt-2 text-xs text-rose-400 font-semibold">{voiceError}</p>}

      {/* Live Wallet Transfer Preview */}
      {parsedTransfer && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs bg-sky-950/60 border border-sky-500/40 rounded-xl px-3 py-2.5">
          <span className="px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 font-extrabold flex items-center gap-1">
            <ArrowLeftRight className="w-3.5 h-3.5" />
            تحويل بين المحافظ
          </span>
          <span className="font-extrabold text-white">{formatMoney(parsedTransfer.amount, currency)}</span>
          <span className="text-slate-300">
            من <strong className="text-rose-300">{parsedTransfer.fromWalletName}</strong> ← إلى{' '}
            <strong className="text-emerald-300">{parsedTransfer.toWalletName}</strong>
          </span>
        </div>
      )}

      {/* Live NLP Transaction Preview */}
      {parsed && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs bg-slate-950/70 border border-slate-800 rounded-xl px-3 py-2">
          <span
            className={`px-2 py-0.5 rounded-full font-bold ${
              parsed.type === 'income'
                ? 'bg-emerald-500/20 text-emerald-300'
                : 'bg-rose-500/20 text-rose-300'
            }`}
          >
            {parsed.type === 'income' ? 'دخل' : 'مصروف'}
          </span>
          <span className="font-extrabold text-white">{formatMoney(parsed.amount, currency)}</span>
          <span className="text-slate-400">•</span>
          <span className="text-emerald-300 font-semibold">{getCategoryMeta(parsed.category).label}</span>
          <span className="text-slate-400">•</span>
          <span className="text-slate-400">{parsed.date}</span>
        </div>
      )}

      {/* Quick examples */}
      {!text && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                setText(ex);
                latestTextRef.current = ex;
              }}
              className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition"
            >
              {ex}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
