package com.aurex.finance;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.widget.RemoteViews;

public class AurexWidgetProvider extends AppWidgetProvider {

    public static void refreshAll(Context context) {
        AppWidgetManager mgr = AppWidgetManager.getInstance(context);
        int[] ids = mgr.getAppWidgetIds(new ComponentName(context, AurexWidgetProvider.class));
        for (int id : ids) {
            updateSingle(context, mgr, id);
        }
    }

    private static void updateSingle(Context context, AppWidgetManager mgr, int appWidgetId) {
        SharedPreferences prefs = context.getSharedPreferences("aurex_widget", Context.MODE_PRIVATE);
        String balance = prefs.getString("balance", "افتح Aurex للمزامنة");
        String today = prefs.getString("today", "0 ج.م");

        RemoteViews views = new RemoteViews(context.getPackageName(), R.layout.aurex_widget);
        views.setTextViewText(R.id.widget_balance, "الرصيد: " + balance);
        views.setTextViewText(R.id.widget_today, "مصروف اليوم: " + today);

        Intent intent = new Intent(context, MainActivity.class);
        PendingIntent pi = PendingIntent.getActivity(
            context,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        views.setOnClickPendingIntent(R.id.widget_root, pi);
        mgr.updateAppWidget(appWidgetId, views);
    }

    @Override
    public void onUpdate(Context context, AppWidgetManager appWidgetManager, int[] appWidgetIds) {
        for (int appWidgetId : appWidgetIds) {
            updateSingle(context, appWidgetManager, appWidgetId);
        }
    }
}
