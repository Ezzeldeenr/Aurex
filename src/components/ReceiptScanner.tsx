import React, { useState } from 'react';
import {
  ScanLine,
  Upload,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  RotateCw,
  RotateCcw,
  Sparkles,
  AlertTriangle,
  ListChecks,
} from 'lucide-react';
import {
  preprocessReceiptImage,
  ScannedReceiptItem,
  scanReceiptLocally,
  scanReceiptWithAiVision,
} from '../lib/receiptOcr';
import { EXPENSE_CATEGORIES, formatMoney, Transaction, UserSettings } from '../types';

interface ReceiptScannerProps {
  currency: string;
  settings: UserSettings;
  onSaveTransaction: (tx: Omit<Transaction, 'id' | 'user_id' | 'created_at'>) => Promise<void>;
}

export const ReceiptScanner: React.FC<ReceiptScannerProps> = ({
  currency,
  settings,
  onSaveTransaction,
}) => {
  const [scanMode, setScanMode] = useState<'tesseract' | 'gemini' | 'ollama'>('tesseract');
  const [visionError, setVisionError] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rotation, setRotation] = useState<number>(0);
  const [enhanceContrast, setEnhanceContrast] = useState<boolean>(true);
  const [wasAutoRotated, setWasAutoRotated] = useState<boolean>(false);

  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [rawText, setRawText] = useState('');
  const [confidence, setConfidence] = useState<number | null>(null);
  const [items, setItems] = useState<ScannedReceiptItem[]>([]);

  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState('groceries');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState('');
  const [saved, setSaved] = useState(false);

  const runScan = async (file: File, rot: number, enhance: boolean, autoDetect = false) => {
    setSaved(false);
    setVisionError('');
    setScanning(true);
    setProgress(5);
    setStatusText('جاري تجهيز الصورة وقراءة الفاتورة...');
    try {
      const res =
        scanMode === 'tesseract'
          ? await scanReceiptLocally(
              file,
              { rotationDeg: rot, autoDetectRotation: autoDetect, enhanceContrast: enhance, lang: 'ara+eng' },
              (pct, status) => {
                setProgress(pct);
                setStatusText(status);
              }
            )
          : await scanReceiptWithAiVision(
              file,
              scanMode,
              {
                geminiApiKey: settings.gemini_api_key,
                ollamaUrl: settings.ollama_url,
                ollamaModel: settings.ollama_model,
              },
              (pct, status) => {
                setProgress(pct);
                setStatusText(status);
              }
            );
      setRotation(res.usedRotation);
      setWasAutoRotated(scanMode === 'tesseract' && autoDetect && res.usedRotation !== 0);
      setPreviewUrl(res.processedDataUrl);
      setRawText(res.rawText);
      setConfidence(res.confidence);
      setItems(res.items);
      setAmount(res.amount > 0 ? String(res.amount) : '');
      setCategory(res.category);
      setDate(res.date);
      setDescription(res.description);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر قراءة الصورة تلقائياً.';
      setVisionError(msg);
      setStatusText(msg);
    } finally {
      setScanning(false);
    }
  };

  const handleFile = async (file: File) => {
    setSelectedFile(file);
    setWasAutoRotated(false);
    setPreviewUrl(URL.createObjectURL(file));
    await runScan(file, 0, enhanceContrast, true);
  };

  const handleRotate = async (delta: number) => {
    if (!selectedFile || scanning) return;
    const nextRot = (rotation + delta + 360) % 360;
    setRotation(nextRot);
    setWasAutoRotated(false);
    try {
      const preview = await preprocessReceiptImage(selectedFile, nextRot, enhanceContrast);
      setPreviewUrl(preview.dataUrl);
    } catch {
      // ignore preview error
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const num = parseFloat(amount);
    if (!num || num <= 0) return;
    await onSaveTransaction({
      type: 'expense',
      amount: num,
      category,
      description: description.trim() || 'فاتورة ممسوحة ضوئياً',
      date,
      source: 'ocr',
    });
    setSaved(true);
    setTimeout(() => setSaved(false), 3000);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-extrabold text-white">قارئ الفواتير الذكي (OCR محسّن)</h2>
          <p className="text-sm text-slate-400">
            يدعم التدوير التلقائي للفواتير بالعرض، تحسين التباين، واستخراج الإجمالي والأصناف محلياً
          </p>
        </div>
        <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 text-xs font-bold">
          <ShieldCheck className="w-4 h-4" />
          <span>يعمل محلياً ومجاناً 100% (بدون API مدفوع)</span>
        </div>
      </div>

      {/* OCR Engine Mode Switcher */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { id: 'tesseract', label: 'محلي مجاني (Tesseract Offline)' },
            { id: 'gemini', label: 'AI Vision (Gemini مجاني 1500/يوم — دقة 99%)' },
            { id: 'ollama', label: 'AI Vision محلي (Ollama Vision)' },
          ] as const
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setScanMode(m.id)}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold border transition ${
              scanMode === m.id
                ? 'bg-emerald-500/15 border-emerald-500 text-emerald-300'
                : 'bg-slate-900 border-slate-800 text-slate-400 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {visionError && (
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 text-xs text-amber-200 font-semibold">
          {visionError}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Upload, Rotation & Preview */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
          <label className="flex flex-col items-center justify-center border-2 border-dashed border-slate-700 hover:border-emerald-500 rounded-2xl p-6 cursor-pointer transition bg-slate-950/50">
            <Upload className="w-9 h-9 text-emerald-400 mb-2.5" />
            <span className="text-sm font-bold text-white">اضغط لاختيار صورة فاتورة (PNG / JPG)</span>
            <span className="text-xs text-slate-400 mt-1">
              لو الفاتورة متصورة بالعرض هيتم تدويرها وتحسين وضوحها تلقائياً
            </span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleFile(f);
              }}
            />
          </label>

          {/* Image Controls */}
          {selectedFile && (
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-950 border border-slate-800">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleRotate(-90)}
                  disabled={scanning}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>تدوير يسار 90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRotate(90)}
                  disabled={scanning}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 flex items-center gap-1.5 transition"
                >
                  <RotateCw className="w-3.5 h-3.5" />
                  <span>تدوير يمين 90°</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleRotate(180)}
                  disabled={scanning}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-bold text-slate-200 transition"
                >
                  قلب 180°
                </button>
                <label className="flex items-center gap-1.5 text-xs text-slate-300 cursor-pointer mr-2">
                  <input
                    type="checkbox"
                    checked={enhanceContrast}
                    onChange={(e) => setEnhanceContrast(e.target.checked)}
                    className="accent-emerald-500"
                  />
                  <span>تحسين التباين</span>
                </label>
              </div>
              <button
                type="button"
                disabled={scanning}
                onClick={() => runScan(selectedFile, rotation, enhanceContrast)}
                className="px-3.5 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-extrabold flex items-center gap-1.5 transition"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>إعادة القراءة ({rotation}°)</span>
              </button>
            </div>
          )}

          {wasAutoRotated && (
            <div className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/25 text-xs text-blue-200 flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-400 shrink-0" />
              <span>
                تم اكتشاف إن الفاتورة متصورة بالعرض، فقمنا بتدويرها تلقائياً 90°. لو الاتجاه مقلوب اضغط <strong>تدوير 90°</strong> ثم <strong>إعادة القراءة</strong>.
              </span>
            </div>
          )}

          {scanning && (
            <div className="p-4 rounded-xl bg-slate-950 border border-slate-800 space-y-2">
              <div className="flex items-center justify-between text-xs text-emerald-400 font-semibold">
                <span className="flex items-center gap-2">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  {statusText}
                </span>
                <span>{progress}%</span>
              </div>
              <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-500 transition-all"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          )}

          {previewUrl && (
            <div className="rounded-xl overflow-hidden border border-slate-800 bg-slate-950 max-h-96 flex items-center justify-center p-2">
              <img src={previewUrl} alt="معاينة الفاتورة" className="max-h-92 object-contain" />
            </div>
          )}

          {confidence !== null && !scanning && (
            <div
              className={`p-3 rounded-xl text-xs flex items-center justify-between border ${
                confidence >= 60
                  ? 'bg-emerald-500/10 border-emerald-500/25 text-emerald-300'
                  : 'bg-amber-500/10 border-amber-500/30 text-amber-300'
              }`}
            >
              <span className="flex items-center gap-1.5 font-semibold">
                {confidence < 60 && <AlertTriangle className="w-4 h-4" />}
                دقة القراءة الآلية: {confidence}%
              </span>
              {confidence < 60 && (
                <span>جرّب التدوير 90° أو 180° وإعادة القراءة لو النص مقلوب</span>
              )}
            </div>
          )}

          {rawText && (
            <div>
              <p className="text-xs font-bold text-slate-400 mb-1.5">النص المستخرج من الفاتورة:</p>
              <pre className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 whitespace-pre-wrap max-h-40 overflow-y-auto">
                {rawText}
              </pre>
            </div>
          )}
        </div>

        {/* Parsed Result Form + Detected Items */}
        <div className="space-y-4">
          <form
            onSubmit={handleSave}
            className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-white font-bold text-base">
              <ScanLine className="w-5 h-5 text-emerald-400" />
              <span>البيانات المستخرجة (قابلة للتعديل قبل الحفظ)</span>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">إجمالي الفاتورة ({currency})</label>
              <input
                type="number"
                step="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                placeholder="مثال: 4186.45"
                className="w-full bg-slate-950 border border-slate-700 focus:border-emerald-500 rounded-xl px-4 py-3 text-base font-bold text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">الفئة</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white outline-none"
              >
                {EXPENSE_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">التاريخ</label>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-slate-400 mb-1.5">الوصف / اسم المتجر</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="مثال: فاتورة سوبر ماركت"
                className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-3 text-sm text-white outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={!amount || scanning}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-800 disabled:text-slate-500 text-slate-950 font-extrabold text-sm transition"
            >
              تسجيل الفاتورة كمصروف في قاعدة البيانات
            </button>

            {saved && (
              <div className="flex items-center justify-center gap-2 text-emerald-400 text-sm font-bold pt-1">
                <CheckCircle2 className="w-4 h-4" />
                <span>تم حفظ الفاتورة بنجاح في معاملاتك!</span>
              </div>
            )}
          </form>

          {/* Detected Line Items */}
          {items.length > 0 && (
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5">
              <h3 className="text-sm font-bold text-white flex items-center gap-2 mb-3">
                <ListChecks className="w-4 h-4 text-emerald-400" />
                <span>الأصناف المكتشفة داخل الفاتورة ({items.length})</span>
              </h3>
              <div className="space-y-1.5 max-h-60 overflow-y-auto pl-1">
                {items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between text-xs p-2 rounded-lg bg-slate-950/70 border border-slate-800/70"
                  >
                    <span className="text-slate-200 truncate">{item.name}</span>
                    <span className="font-bold text-emerald-400 shrink-0">
                      {formatMoney(item.price, currency)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
