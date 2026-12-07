import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, Sparkles, User, Calculator, CheckCircle2 } from 'lucide-react';
import { ChatMessage, UserSettings } from '../types';
import { SuggestedBudgetItem } from '../lib/aiAdvisor';

interface SmartChatProps {
  messages: ChatMessage[];
  settings: UserSettings;
  lastSuggestedPlan: SuggestedBudgetItem[] | null;
  onSend: (question: string) => Promise<void>;
  onClear: () => Promise<void>;
  onApplyPlan: (plan: SuggestedBudgetItem[]) => Promise<void>;
}

const QUICK_PROMPTS = [
  'بناءً على المرتب والأقساط اديني خطة إنفاق وإدارة',
  'مرتبي 15000 اعملي خطة مصاريف وتوفير',
  'إيه حالة الأقساط والالتزامات القادمة؟',
  'إيه ملخص وضعي المالي الشهر ده؟',
  'أكتر حاجة بصرف عليها فلوس إيه؟',
  'حلل محفظة الاستثمار وأرصدة المحافظ',
];

function renderFormattedText(content: string) {
  return content.split('\n').map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*)/g);
    return (
      <div key={lineIdx} className={line.trim() === '' ? 'h-2' : 'leading-relaxed'}>
        {parts.map((part, i) => {
          if (part.startsWith('**') && part.endsWith('**')) {
            return (
              <strong key={i} className="font-extrabold text-white">
                {part.slice(2, -2)}
              </strong>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </div>
    );
  });
}

export const SmartChat: React.FC<SmartChatProps> = ({
  messages,
  settings,
  lastSuggestedPlan,
  onSend,
  onClear,
  onApplyPlan,
}) => {
  const [input, setInput] = useState('');
  const [salaryInput, setSalaryInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [planApplied, setPlanApplied] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleSend = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;
    setInput('');
    setPlanApplied(false);
    setLoading(true);
    try {
      await onSend(trimmed);
    } finally {
      setLoading(false);
    }
  };

  const handleGeneratePlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(salaryInput);
    const prompt =
      num && num > 0
        ? `مرتبي ${num} ${settings.currency} اعملي خطة مصاريف وإدارة كاملة بناءً على أقساطي وبياناتي`
        : 'بناءً على المرتب والأقساط والبيانات الموجودة اعملي خطة مصاريف وإدارة للشهر';
    setSalaryInput('');
    await handleSend(prompt);
  };

  const providerLabel =
    settings.ai_provider === 'ollama'
      ? `Ollama المحلي (${settings.ollama_model})`
      : settings.ai_provider === 'gemini' && settings.gemini_api_key
      ? 'Gemini API'
      : 'محرك ميزان الذكي المحلي (مجاني 100%)';

  return (
    <div className="flex flex-col h-[calc(100vh-4.5rem)] max-h-[840px]">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
        <div>
          <h2 className="text-2xl font-extrabold text-white flex items-center gap-2">
            <Bot className="w-6 h-6 text-emerald-400" />
            <span>المساعد المالي ومخطط المرتب الذكي</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
            <span>يعمل الآن بـ: {providerLabel}</span>
          </p>
        </div>
        <button
          onClick={onClear}
          className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-slate-800 text-xs font-semibold text-slate-300 flex items-center gap-1.5 transition"
        >
          <Trash2 className="w-3.5 h-3.5" />
          <span>مسح المحادثة</span>
        </button>
      </div>

      {/* Interactive Salary & Budget Plan Generator Bar */}
      <form
        onSubmit={handleGeneratePlan}
        className="mb-3 p-3.5 rounded-2xl bg-gradient-to-l from-emerald-950/50 via-slate-900 to-slate-900 border border-emerald-500/30 flex flex-wrap items-center gap-2.5"
      >
        <div className="flex items-center gap-2 text-emerald-400 text-xs font-extrabold">
          <Calculator className="w-4 h-4" />
          <span>مخطط المرتب الذكي:</span>
        </div>
        <input
          type="number"
          value={salaryInput}
          onChange={(e) => setSalaryInput(e.target.value)}
          placeholder={`أدخل مرتبك الشهري (${settings.currency}) أو اتركه فارغاً لاستخدام دخلك الحالي...`}
          className="flex-1 min-w-[220px] bg-slate-950/90 border border-slate-700 focus:border-emerald-500 rounded-xl px-3.5 py-2 text-xs text-white placeholder-slate-500 outline-none"
        />
        <button
          type="submit"
          disabled={loading}
          className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition shrink-0"
        >
          اصنع لي خطة مصاريف وإدارة
        </button>
      </form>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-1.5 mb-3">
        {QUICK_PROMPTS.map((q) => (
          <button
            key={q}
            onClick={() => handleSend(q)}
            disabled={loading}
            className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-emerald-500/15 border border-slate-800 hover:border-emerald-500/30 text-[11px] font-semibold text-slate-300 hover:text-emerald-300 transition"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Messages Container */}
      <div className="flex-1 overflow-y-auto bg-slate-900/75 border border-slate-800 rounded-2xl p-4 space-y-4">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          return (
            <div key={msg.id} className={`flex gap-3 ${isUser ? 'flex-row-reverse' : 'flex-row'}`}>
              <div
                className={`w-9 h-9 rounded-xl shrink-0 flex items-center justify-center ${
                  isUser ? 'bg-blue-500/20 text-blue-400' : 'bg-emerald-500/20 text-emerald-400'
                }`}
              >
                {isUser ? <User className="w-5 h-5" /> : <Bot className="w-5 h-5" />}
              </div>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm ${
                  isUser
                    ? 'bg-emerald-600 text-white font-semibold'
                    : 'bg-slate-950/90 border border-slate-800 text-slate-200'
                }`}
              >
                {isUser ? msg.content : renderFormattedText(msg.content)}
              </div>
            </div>
          );
        })}

        {/* One-Click Apply Plan Action Card */}
        {lastSuggestedPlan && lastSuggestedPlan.length > 0 && !loading && (
          <div className="p-3.5 rounded-2xl bg-emerald-500/10 border border-emerald-500/35 flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs font-bold text-emerald-200">
              هل تريد تطبيق حدود هذه الخطة تلقائياً على ميزانيات الشهر في قاعدة البيانات؟
            </span>
            {planApplied ? (
              <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-400">
                <CheckCircle2 className="w-4 h-4" />
                تم تطبيق الخطة على ميزانيات الشهر بنجاح!
              </span>
            ) : (
              <button
                onClick={async () => {
                  await onApplyPlan(lastSuggestedPlan);
                  setPlanApplied(true);
                }}
                className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold transition"
              >
                تطبيق الخطة على ميزانيات الشهر ✓
              </button>
            )}
          </div>
        )}

        {loading && (
          <div className="flex gap-3">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Bot className="w-5 h-5" />
            </div>
            <div className="bg-slate-950 border border-slate-800 rounded-2xl px-4 py-3 text-sm text-slate-400">
              جاري تحليل مرتبك وأقساطك ومصاريفك لتجهيز الخطة...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          handleSend(input);
        }}
        className="mt-3 flex gap-2"
      >
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder='مثال: "مرتبي 22000 اعملي خطة مصاريف" أو "بناءً على المرتب اديني خطة إنفاق"...'
          className="flex-1 bg-slate-900 border border-slate-700 focus:border-emerald-500 rounded-xl px-4 py-3 text-sm text-white placeholder-slate-500 outline-none"
        />
        <button
          type="submit"
          disabled={!input.trim() || loading}
          className="px-5 py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-bold text-sm flex items-center gap-2 transition"
        >
          <Send className="w-4 h-4" />
          <span>إرسال</span>
        </button>
      </form>
    </div>
  );
};
