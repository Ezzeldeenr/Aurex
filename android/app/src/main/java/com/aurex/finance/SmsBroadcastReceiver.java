package com.aurex.finance;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.provider.Telephony;
import android.telephony.SmsMessage;

public class SmsBroadcastReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) {
            return;
        }
        try {
            SmsMessage[] messages = Telephony.Sms.Intents.getMessagesFromIntent(intent);
            if (messages == null || messages.length == 0) return;

            StringBuilder fullBody = new StringBuilder();
            for (SmsMessage msg : messages) {
                if (msg != null && msg.getMessageBody() != null) {
                    fullBody.append(msg.getMessageBody());
                }
            }
            String body = fullBody.toString().trim();
            if (body.isEmpty()) return;

            // Only capture financial/banking/wallet SMS messages
            String lower = body.toLowerCase();
            boolean isFinancial =
                lower.contains("egp") ||
                lower.contains("instapay") ||
                lower.contains("ipn") ||
                lower.contains("cib") ||
                lower.contains("nbe") ||
                lower.contains("qnb") ||
                lower.contains("vodafone") ||
                lower.contains("fawry") ||
                body.contains("ج.م") ||
                body.contains("جنيه") ||
                body.contains("خصم") ||
                body.contains("إيداع") ||
                body.contains("ايداع") ||
                body.contains("انستاباي") ||
                body.contains("إنستاباي") ||
                body.contains("فودافون كاش");

            if (!isFinancial) return;

            SharedPreferences prefs = context.getSharedPreferences("aurex_sms_inbox", Context.MODE_PRIVATE);
            String existing = prefs.getString("pending_sms", "");
            String next = existing.isEmpty() ? body : existing + "\n\n" + body;
            prefs.edit().putString("pending_sms", next).apply();
        } catch (Exception ignored) {
        }
    }
}
