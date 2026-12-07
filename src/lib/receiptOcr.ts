import Tesseract from 'tesseract.js';
import { normalizeArabicDigits, parseArabicTransaction } from './arabicNlp';

export interface ScannedReceiptItem {
  name: string;
  price: number;
}

export interface ScannedReceiptResult {
  rawText: string;
  amount: number;
  date: string;
  description: string;
  category: string;
  items: ScannedReceiptItem[];
  confidence: number;
  usedRotation: number;
  processedDataUrl: string;
}

function loadImageElement(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = (e) => {
      URL.revokeObjectURL(url);
      reject(e);
    };
    img.src = url;
  });
}

/**
 * Rotates image, automatically crops dark desk/keyboard background around the white receipt,
 * keeps receipt width crisp (~1400px) even on very long receipts, and enhances contrast.
 */
export async function preprocessReceiptImage(
  file: File,
  rotationDeg: number,
  enhanceContrast = true,
  cropSlice?: { yStartRatio: number; yEndRatio: number }
): Promise<{ dataUrl: string; width: number; height: number }> {
  const img = await loadImageElement(file);
  const rad = (rotationDeg * Math.PI) / 180;
  const swap = rotationDeg % 180 !== 0;
  const rawW = swap ? img.height : img.width;
  const rawH = swap ? img.width : img.height;

  // Step 1: Draw rotated image at native resolution (capped safely for memory)
  const preScale = rawW > 2200 ? 2200 / rawW : 1;
  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = Math.round(rawW * preScale);
  tempCanvas.height = Math.round(rawH * preScale);
  const tCtx = tempCanvas.getContext('2d');
  if (!tCtx) throw new Error('Canvas unavailable');

  tCtx.fillStyle = '#ffffff';
  tCtx.fillRect(0, 0, tempCanvas.width, tempCanvas.height);
  tCtx.save();
  tCtx.translate(tempCanvas.width / 2, tempCanvas.height / 2);
  tCtx.rotate(rad);
  tCtx.drawImage(
    img,
    (-img.width * preScale) / 2,
    (-img.height * preScale) / 2,
    img.width * preScale,
    img.height * preScale
  );
  tCtx.restore();

  // Step 2: Auto-crop dark desk/keyboard margins on left & right of white receipt paper
  const rawData = tCtx.getImageData(0, 0, tempCanvas.width, tempCanvas.height).data;
  const W = tempCanvas.width;
  const H = tempCanvas.height;

  let leftX = 0;
  let rightX = W - 1;
  const colBrightThreshold = 115;

  const isBrightColumn = (x: number) => {
    let bright = 0;
    const stepY = Math.max(1, Math.floor(H / 40));
    let total = 0;
    for (let y = 0; y < H; y += stepY) {
      const idx = (y * W + x) * 4;
      const lum = 0.299 * rawData[idx] + 0.587 * rawData[idx + 1] + 0.114 * rawData[idx + 2];
      if (lum > colBrightThreshold) bright++;
      total++;
    }
    return bright / Math.max(1, total) > 0.35;
  };

  while (leftX < W * 0.35 && !isBrightColumn(leftX)) leftX += 2;
  while (rightX > W * 0.65 && !isBrightColumn(rightX)) rightX -= 2;

  const cropX = Math.max(0, leftX - 6);
  const cropW = Math.max(100, Math.min(W - cropX, rightX - cropX + 12));
  const cropY = cropSlice ? Math.floor(H * cropSlice.yStartRatio) : 0;
  const cropH = cropSlice
    ? Math.max(100, Math.floor(H * (cropSlice.yEndRatio - cropSlice.yStartRatio)))
    : H;

  // Step 3: Scale based on WIDTH (keep receipt width ~1400px so small thermal fonts stay crisp!)
  const targetWidth = Math.min(1600, Math.max(1200, cropW));
  let scale = targetWidth / cropW;
  // Guard max canvas height for browser stability
  if (cropH * scale > 7500) {
    scale = 7500 / cropH;
  }

  const outCanvas = document.createElement('canvas');
  outCanvas.width = Math.round(cropW * scale);
  outCanvas.height = Math.round(cropH * scale);
  const oCtx = outCanvas.getContext('2d');
  if (!oCtx) throw new Error('Output canvas unavailable');

  oCtx.fillStyle = '#ffffff';
  oCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);
  oCtx.drawImage(tempCanvas, cropX, cropY, cropW, cropH, 0, 0, outCanvas.width, outCanvas.height);

  if (enhanceContrast) {
    const imgData = oCtx.getImageData(0, 0, outCanvas.width, outCanvas.height);
    const d = imgData.data;

    // Gentle grayscale + local-friendly contrast boost (preserves Arabic diacritics & thin dots)
    let sum = 0;
    let count = 0;
    for (let i = 0; i < d.length; i += 16) {
      sum += 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      count++;
    }
    const mean = sum / Math.max(1, count);
    const whitePoint = Math.min(245, Math.max(170, mean + 32));
    const blackPoint = Math.max(20, mean - 95);
    const span = Math.max(30, whitePoint - blackPoint);

    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      let norm = (lum - blackPoint) / span;
      norm = Math.max(0, Math.min(1, norm));
      // Mild S-curve for cleaner black ink on white paper
      const v = Math.round(Math.pow(norm, 0.85) * 255);
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
    }
    oCtx.putImageData(imgData, 0, 0);
  }

  return {
    dataUrl: outCanvas.toDataURL('image/png'),
    width: outCanvas.width,
    height: outCanvas.height,
  };
}

export async function getImageDimensions(file: File): Promise<{ width: number; height: number }> {
  const img = await loadImageElement(file);
  return { width: img.width, height: img.height };
}

/**
 * Scores a quick OCR sample so we can automatically pick 270° vs 90° (upright vs upside down).
 */
function scoreOcrSample(text: string, confidence: number): number {
  const norm = normalizeArabicDigits(text);
  const decimalPrices = (norm.match(/\b\d{1,5}\.\d{2}\b/g) || []).length;
  const arabicWords = (norm.match(/[\u0600-\u06FF]{3,}/g) || []).length;
  const receiptWords = (
    norm.match(/(الإجمالي|الاجمالي|الصنف|الكمية|السعر|القيمة|Date|Total|EGP|Store|Hotline)/gi) || []
  ).length;
  return confidence + decimalPrices * 8 + arabicWords * 3 + receiptWords * 25;
}

export async function detectBestRotation(
  file: File,
  enhanceContrast: boolean,
  onProgress?: (pct: number, statusText: string) => void
): Promise<number> {
  const dims = await getImageDimensions(file);
  const isLandscape = dims.width > dims.height * 1.3;
  if (!isLandscape) return 0;

  onProgress?.(8, 'جاري اختبار اتجاه الفاتورة تلقائياً (270° مقابل 90°)...');
  // Test bottom 45% slice (where totals & dates usually are) at 270° and 90°
  const sample270 = await preprocessReceiptImage(file, 270, enhanceContrast, {
    yStartRatio: 0.55,
    yEndRatio: 1,
  });
  const res270 = await Tesseract.recognize(sample270.dataUrl, 'ara+eng');
  const score270 = scoreOcrSample(res270.data.text || '', res270.data.confidence || 0);

  onProgress?.(22, 'جاري مقارنة الاتجاه المعاكس لاختيار الأدق...');
  const sample90 = await preprocessReceiptImage(file, 90, enhanceContrast, {
    yStartRatio: 0.55,
    yEndRatio: 1,
  });
  const res90 = await Tesseract.recognize(sample90.dataUrl, 'ara+eng');
  const score90 = scoreOcrSample(res90.data.text || '', res90.data.confidence || 0);

  return score270 >= score90 ? 270 : 90;
}

export async function scanReceiptLocally(
  imageFile: File,
  options: {
    rotationDeg?: number;
    autoDetectRotation?: boolean;
    enhanceContrast?: boolean;
    lang?: 'ara+eng' | 'ara' | 'eng';
  } = {},
  onProgress?: (pct: number, statusText: string) => void
): Promise<ScannedReceiptResult> {
  const enhanceContrast = options.enhanceContrast ?? true;
  const lang = options.lang ?? 'ara+eng';

  let usedRotation = options.rotationDeg ?? 0;
  if (options.autoDetectRotation) {
    usedRotation = await detectBestRotation(imageFile, enhanceContrast, onProgress);
  }

  onProgress?.(32, `جاري تجهيز الفاتورة بالاتجاه الصحيح (${usedRotation}°) وقص الخلفية...`);
  const processed = await preprocessReceiptImage(imageFile, usedRotation, enhanceContrast);

  const result = await Tesseract.recognize(processed.dataUrl, lang, {
    logger: (m) => {
      if (onProgress && typeof m.progress === 'number') {
        const pct = 35 + Math.round(m.progress * 65);
        const statusMap: Record<string, string> = {
          'loading tesseract core': 'جاري تجهيز محرك القراءة المحلي...',
          'initializing tesseract': 'جاري تهيئة المحرك...',
          'loading language traineddata': 'جاري تحميل حزمة اللغة العربية والإنجليزية...',
          'initializing api': 'جاري التحضير...',
          'recognizing text': 'جاري استخراج النص والأرقام والأصناف من الفاتورة...',
        };
        onProgress(Math.min(99, pct), statusMap[m.status] || 'جاري تحليل الفاتورة محلياً...');
      }
    },
  });

  const rawText = result.data.text || '';
  const confidence = Math.round(result.data.confidence || 0);
  const normalized = normalizeArabicDigits(rawText);
  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  // 1. Smart Total Detection — strongly prioritizes decimal totals near Total / الإجمالي / كارت ائتمان
  let detectedAmount = 0;
  const totalKeywords =
    /(الإجمالي|الاجمالي|إجمالي|اجمالي|المجموع|الصافي|المطلوب|كارت\s*ائتمان|كارت|نقدي|المدفوع|total|grand\s*total|net\s*amount|amount\s*due)/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (totalKeywords.test(line)) {
      const candidates = [line, lines[i + 1] || '', lines[i - 1] || '', lines[i + 2] || ''];
      for (const c of candidates) {
        // Prefer decimal prices like 4186.45
        const decNums = [...c.matchAll(/(\d{1,6}\.\d{2})\b/g)]
          .map((m) => parseFloat(m[1]))
          .filter((n) => !isNaN(n) && n > 1 && n < 250000);
        if (decNums.length > 0) {
          detectedAmount = Math.max(detectedAmount, ...decNums);
        }
      }
    }
  }

  // Fallback 1: Largest decimal monetary value (XXXX.XX) in the receipt (ignoring years/hotlines)
  if (!detectedAmount) {
    const decimalNums = [...normalized.matchAll(/\b(\d{1,6}\.\d{2})\b/g)]
      .map((m) => parseFloat(m[1]))
      .filter((n) => !isNaN(n) && n > 1 && n < 250000);
    if (decimalNums.length > 0) {
      detectedAmount = Math.max(...decimalNums);
    }
  }

  // Fallback 2: Reasonable integer amount (excluding 4-digit years and 5-digit Egyptian hotlines like 15677/13946)
  if (!detectedAmount) {
    const anyNums = [...normalized.matchAll(/\b(\d{2,5})\b/g)]
      .map((m) => parseFloat(m[1]))
      .filter((n) => !isNaN(n) && n > 5 && n < 50000 && !(n >= 1990 && n <= 2035));
    if (anyNums.length > 0) {
      detectedAmount = Math.max(...anyNums);
    }
  }

  // 2. Extract Date (DD/MM/YYYY or YYYY-MM-DD)
  let detectedDate = new Date().toISOString().slice(0, 10);
  const isoDate = normalized.match(/(20\d{2})[-/.](\d{1,2})[-/.](\d{1,2})/);
  const dmyDate = normalized.match(/(\d{1,2})[-/.](\d{1,2})[-/.](20\d{2})/);
  if (isoDate) {
    detectedDate = `${isoDate[1]}-${isoDate[2].padStart(2, '0')}-${isoDate[3].padStart(2, '0')}`;
  } else if (dmyDate) {
    const day = Number(dmyDate[1]);
    const month = Number(dmyDate[2]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      detectedDate = `${dmyDate[3]}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    }
  }

  // 3. Extract line items (lines containing text + decimal price)
  const items: ScannedReceiptItem[] = [];
  for (const line of lines) {
    if (totalKeywords.test(line)) continue;
    const priceMatch = line.match(/(\d{1,5}\.\d{2})\b/);
    if (priceMatch) {
      const price = parseFloat(priceMatch[1]);
      const namePart = line
        .replace(/(\d+(?:[.,]\d+)?)/g, '')
        .replace(/[^\u0600-\u06FFa-zA-Z\s]/g, '')
        .trim();
      if (price > 0 && (detectedAmount === 0 || price < detectedAmount) && namePart.length >= 3) {
        items.push({ name: namePart.slice(0, 40), price });
      }
    }
  }

  // 4. Smart category & description
  const lowerAll = normalized.toLowerCase();
  let category = 'bills';
  if (
    items.length >= 3 ||
    /سوبر|ماركت|كارفور|كازيون|بيم|أرز|ارز|لبن|جبن|سكر|شاي|زيت|مكرونة|خضار|فاكهة|صنف|الأصناف|الاصناف|سعر|كمية|قيمة|egp/.test(
      lowerAll
    )
  ) {
    category = 'groceries';
  } else {
    const nlpGuess = parseArabicTransaction(`${detectedAmount || 100} ${normalized}`);
    if (nlpGuess?.category && nlpGuess.type === 'expense' && nlpGuess.category !== 'other_expense') {
      category = nlpGuess.category;
    }
  }

  const merchantLine =
    lines.find((l) => /[\u0600-\u06FF]{4,}/.test(l) && !totalKeywords.test(l) && l.length > 4) ||
    (category === 'groceries' ? 'مشتريات سوبر ماركت' : 'فاتورة ممسوحة ضوئياً');

  return {
    rawText,
    amount: detectedAmount || 0,
    date: detectedDate,
    description:
      items.length > 2
        ? `فاتورة سوبر ماركت (${items.length} أصناف)`
        : `فاتورة: ${merchantLine.slice(0, 42)}`,
    category,
    items: items.slice(0, 30),
    confidence,
    usedRotation,
    processedDataUrl: processed.dataUrl,
  };
}

/**
 * High-accuracy AI Vision OCR using either Gemini Free Tier (up to 1500/day)
 * or local Ollama Vision (e.g. llama3.2-vision / qwen2.5vl) — reads crumpled & 76-item receipts accurately.
 */
export async function scanReceiptWithAiVision(
  imageFile: File,
  provider: 'gemini' | 'ollama',
  config: { geminiApiKey?: string; ollamaUrl?: string; ollamaModel?: string },
  onProgress?: (pct: number, statusText: string) => void
): Promise<ScannedReceiptResult> {
  onProgress?.(20, 'جاري تجهيز الصورة لإرسالها لمحرك الرؤية الذكي (AI Vision)...');
  const base64 = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      resolve(res.split(',')[1] || '');
    };
    reader.onerror = reject;
    reader.readAsDataURL(imageFile);
  });

  const prompt = `اقرأ هذه الفاتورة (حتى لو كانت مائلة أو بالعرض أو طويلة باللغة العربية أو الإنجليزية) وأرجع JSON فقط بهذا الشكل الدقيق بدون أي نص إضافي:
{
  "amount": 0,
  "date": "YYYY-MM-DD",
  "description": "اسم المتجر أو ملخص الفاتورة بالعربية",
  "category": "groceries | food | bills | transport | shopping | health | entertainment | other_expense",
  "items": [{"name": "اسم الصنف", "price": 0}]
}`;

  let rawJsonText = '';

  if (provider === 'gemini') {
    if (!config.geminiApiKey?.trim()) {
      throw new Error('أضف مفتاح Gemini المجاني في الإعدادات أولاً لتفعيل قراءة الفواتير بـ AI Vision.');
    }
    onProgress?.(55, 'جاري تحليل الفاتورة بدقة عالية عبر Gemini Vision...');
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(
        config.geminiApiKey.trim()
      )}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                { inline_data: { mime_type: imageFile.type || 'image/jpeg', data: base64 } },
              ],
            },
          ],
        }),
      }
    );
    if (!res.ok) throw new Error('تعذر الاتصال بـ Gemini Vision، تأكد من صحة المفتاح والإنترنت.');
    const data = await res.json();
    rawJsonText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '';
  } else {
    onProgress?.(55, 'جاري تحليل الفاتورة محلياً عبر Ollama Vision...');
    const url = (config.ollamaUrl || 'http://localhost:11434').replace(/\/$/, '');
    const res = await fetch(`${url}/api/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: config.ollamaModel || 'llama3.2-vision',
        prompt,
        images: [base64],
        stream: false,
      }),
    });
    if (!res.ok) throw new Error('تعذر الاتصال بـ Ollama المحلي، تأكد من تشغيله وتثبيت موديل vision.');
    const data = await res.json();
    rawJsonText = data?.response || '';
  }

  onProgress?.(90, 'جاري استخراج الإجمالي والأصناف...');
  const jsonMatch = rawJsonText.match(/\{[\s\S]*\}/);
  if (!jsonMatch) throw new Error('لم يتمكن المحرك من استخراج بيانات JSON واضحة.');
  const parsed = JSON.parse(jsonMatch[0]);

  return {
    rawText: rawJsonText,
    amount: Number(parsed.amount) || 0,
    date: typeof parsed.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(parsed.date)
      ? parsed.date
      : new Date().toISOString().slice(0, 10),
    description: parsed.description || 'فاتورة (AI Vision)',
    category: parsed.category || 'groceries',
    items: Array.isArray(parsed.items)
      ? parsed.items.map((it: { name?: string; price?: number }) => ({
          name: String(it.name || 'صنف'),
          price: Number(it.price) || 0,
        }))
      : [],
    confidence: 98,
    usedRotation: 0,
    processedDataUrl: URL.createObjectURL(imageFile),
  };
}
