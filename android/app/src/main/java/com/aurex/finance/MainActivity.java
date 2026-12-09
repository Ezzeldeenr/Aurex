package com.aurex.finance;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import com.getcapacitor.BridgeActivity;
import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.ArrayList;
import org.json.JSONObject;

public class MainActivity extends BridgeActivity {

    private SpeechRecognizer inlineSpeech;

    private void emitJs(String js) {
        runOnUiThread(() -> {
            if (bridge != null && bridge.getWebView() != null) {
                bridge.getWebView().evaluateJavascript(js, null);
            }
        });
    }

    public class WidgetBridge {
        private final Context ctx;

        WidgetBridge(Context ctx) {
            this.ctx = ctx;
        }

        @JavascriptInterface
        public void updateStats(String balance, String todaySpent) {
            SharedPreferences prefs = ctx.getSharedPreferences("aurex_widget", Context.MODE_PRIVATE);
            prefs.edit()
                .putString("balance", balance != null ? balance : "--")
                .putString("today", todaySpent != null ? todaySpent : "0")
                .apply();
            AurexWidgetProvider.refreshAll(ctx);
        }

        @JavascriptInterface
        public void showInstantNotification(int id, String title, String body) {
            AurexNotificationReceiver.showNotification(ctx, id, title, body);
        }

        /** Schedule a real OS-level background alarm notification that fires even when Aurex is completely CLOSED! */
        @JavascriptInterface
        public void scheduleNotification(int id, long triggerAtMillis, String title, String body) {
            try {
                if (triggerAtMillis <= System.currentTimeMillis()) return;
                AurexNotificationReceiver.ensureChannel(ctx);
                AlarmManager am = (AlarmManager) ctx.getSystemService(Context.ALARM_SERVICE);
                if (am == null) return;
                Intent intent = new Intent(ctx, AurexNotificationReceiver.class);
                intent.putExtra("notif_id", id);
                intent.putExtra("title", title);
                intent.putExtra("body", body);
                PendingIntent pi = PendingIntent.getBroadcast(
                    ctx,
                    id,
                    intent,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                } else {
                    am.set(AlarmManager.RTC_WAKEUP, triggerAtMillis, pi);
                }
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public String drainPendingBankSms() {
            SharedPreferences prefs = ctx.getSharedPreferences("aurex_sms_inbox", Context.MODE_PRIVATE);
            String pending = prefs.getString("pending_sms", "");
            if (!pending.isEmpty()) {
                prefs.edit().remove("pending_sms").apply();
            }
            return pending;
        }

        @JavascriptInterface
        public void requestSmsPermission() {
            if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECEIVE_SMS)
                != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                    MainActivity.this,
                    new String[]{Manifest.permission.RECEIVE_SMS},
                    771
                );
            }
        }

        /** Inline Android SpeechRecognizer — ZERO external recorder popup, partial live results, prefers offline! */
        @JavascriptInterface
        public void startInlineVoice() {
            runOnUiThread(() -> {
                if (ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.RECORD_AUDIO)
                    != PackageManager.PERMISSION_GRANTED) {
                    ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[]{Manifest.permission.RECORD_AUDIO},
                        772
                    );
                    emitJs("window.__aurexVoiceError && window.__aurexVoiceError('اسمح بصلاحية الميكروفون ثم اضغط مرة أخرى');");
                    return;
                }
                if (!SpeechRecognizer.isRecognitionAvailable(MainActivity.this)) {
                    emitJs("window.__aurexVoiceError && window.__aurexVoiceError('محرك الصوت غير متاح على هذا الجهاز');");
                    return;
                }
                try {
                    if (inlineSpeech != null) {
                        inlineSpeech.destroy();
                    }
                    inlineSpeech = SpeechRecognizer.createSpeechRecognizer(MainActivity.this);
                    inlineSpeech.setRecognitionListener(new RecognitionListener() {
                        @Override public void onReadyForSpeech(Bundle params) {}
                        @Override public void onBeginningOfSpeech() {}
                        @Override public void onRmsChanged(float rmsdB) {}
                        @Override public void onBufferReceived(byte[] buffer) {}
                        @Override public void onEndOfSpeech() {}

                        @Override
                        public void onPartialResults(Bundle partialResults) {
                            ArrayList<String> list = partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                            if (list != null && !list.isEmpty()) {
                                String q = JSONObject.quote(list.get(0));
                                emitJs("window.__aurexVoiceResult && window.__aurexVoiceResult(" + q + ", false);");
                            }
                        }

                        @Override
                        public void onResults(Bundle results) {
                            ArrayList<String> list = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                            if (list != null && !list.isEmpty()) {
                                String q = JSONObject.quote(list.get(0));
                                emitJs("window.__aurexVoiceResult && window.__aurexVoiceResult(" + q + ", true);");
                            } else {
                                emitJs("window.__aurexVoiceEnd && window.__aurexVoiceEnd();");
                            }
                        }

                        @Override
                        public void onError(int error) {
                            String msg = "";
                            if (error == SpeechRecognizer.ERROR_NO_MATCH || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
                                msg = "لم ألتقط كلاماً واضحاً — قرّب المايك وتحدث بوضوح";
                            } else if (error == SpeechRecognizer.ERROR_NETWORK || error == SpeechRecognizer.ERROR_NETWORK_TIMEOUT) {
                                msg = "تأكد من الاتصال بالإنترنت أو استخدم مايك الكيبورد";
                            } else if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                                msg = "اسمح بصلاحية الميكروفون من إعدادات التطبيق";
                            }
                            if (!msg.isEmpty()) {
                                emitJs("window.__aurexVoiceError && window.__aurexVoiceError(" + JSONObject.quote(msg) + ");");
                            } else {
                                emitJs("window.__aurexVoiceEnd && window.__aurexVoiceEnd();");
                            }
                        }

                        @Override public void onEvent(int eventType, Bundle params) {}
                    });

                    Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ar-EG");
                    intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, "ar-EG");
                    intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
                    intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
                    intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1300L);
                    intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 1100L);
                    inlineSpeech.startListening(intent);
                } catch (Exception e) {
                    emitJs("window.__aurexVoiceError && window.__aurexVoiceError('تعذر تشغيل الميكروفون الفوري');");
                }
            });
        }

        @JavascriptInterface
        public void stopInlineVoice() {
            runOnUiThread(() -> {
                if (inlineSpeech != null) {
                    try { inlineSpeech.stopListening(); } catch (Exception ignored) {}
                }
            });
        }

        /** Direct zero-CORS Egyptian Sagha live HTML fetcher for Android APK */
        @JavascriptInterface
        public String fetchSaghaHtml() {
            try {
                URL url = new URL("https://market.isagha.com/prices");
                HttpURLConnection conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setConnectTimeout(7000);
                conn.setReadTimeout(7000);
                conn.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36");
                if (conn.getResponseCode() != 200) return "";
                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream(), "UTF-8"));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();
                return sb.toString();
            } catch (Exception e) {
                return "";
            }
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        // Bank-Grade Screen Protection: block screenshots, screen recording & hide Recent Apps preview!
        getWindow().setFlags(
            WindowManager.LayoutParams.FLAG_SECURE,
            WindowManager.LayoutParams.FLAG_SECURE
        );

        // Keep WebView strictly BELOW Status Bar / Notch / Camera cutout (NEVER hidden underneath!)
        WindowCompat.setDecorFitsSystemWindows(getWindow(), true);
        getWindow().setStatusBarColor(Color.parseColor("#08080A"));
        getWindow().setNavigationBarColor(Color.parseColor("#08080A"));
        WindowInsetsControllerCompat ctrl = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (ctrl != null) {
            ctrl.setAppearanceLightStatusBars(false);
            ctrl.setAppearanceLightNavigationBars(false);
        }

        // Request Android 13+ POST_NOTIFICATIONS permission so background notifications always arrive
        AurexNotificationReceiver.ensureChannel(this);
        if (Build.VERSION.SDK_INT >= 33) {
            if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
                ActivityCompat.requestPermissions(
                    this,
                    new String[]{Manifest.permission.POST_NOTIFICATIONS},
                    773
                );
            }
        }

        if (this.bridge != null && this.bridge.getWebView() != null) {
            this.bridge.getWebView().addJavascriptInterface(new WidgetBridge(this), "AurexNativeWidget");
        }
    }

    @Override
    @SuppressWarnings("deprecation")
    public void onBackPressed() {
        if (bridge != null && bridge.getWebView() != null) {
            bridge.getWebView().evaluateJavascript(
                "(function(){ return window.__aurexHardwareBack ? window.__aurexHardwareBack() : false; })()",
                value -> {
                    if (!"true".equals(value)) {
                        runOnUiThread(() -> MainActivity.super.onBackPressed());
                    }
                }
            );
        } else {
            super.onBackPressed();
        }
    }

    @Override
    public void onDestroy() {
        if (inlineSpeech != null) {
            try { inlineSpeech.destroy(); } catch (Exception ignored) {}
            inlineSpeech = null;
        }
        super.onDestroy();
    }
}
