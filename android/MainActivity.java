package io.github.devdavinci.japaneselearninggap;

import android.app.Activity;
import android.webkit.JavascriptInterface;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.util.Base64;
import java.util.Locale;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebChromeClient;
import android.webkit.JsResult;
import android.app.AlertDialog;
import android.graphics.Color;

import java.io.IOException;
import java.io.InputStream;
import java.io.ByteArrayOutputStream;

public final class MainActivity extends Activity {
    private WebView browser;
    private TextToSpeech speech;
    private boolean speechReady;
    private boolean destroyed;
    private int generation;
    private String waitingText;
    private String waitingLanguage;
    private int waitingId;

    private void voiceError(int id) {
        if (!destroyed && id == generation) {
            browser.evaluateJavascript("voiceError(" + id + ")", null);
        }
    }

    private void speak(String text, String language, int id) {
        if (destroyed) return;
        generation = id;
        if (speech == null) {
            waitingText = text;
            waitingLanguage = language;
            waitingId = id;
            speech = new TextToSpeech(this, status -> runOnUiThread(() -> {
                if (destroyed) return;
                speechReady = status == TextToSpeech.SUCCESS;
                if (speechReady) {
                    speech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String token) {}
                        @Override public void onDone(String token) {}
                        @Override public void onError(String token) {
                            runOnUiThread(() -> voiceError(Integer.parseInt(token)));
                        }
                    });
                }
                playPending();
            }));
        } else {
            waitingText = text;
            waitingLanguage = language;
            waitingId = id;
            if (speechReady) playPending();
            else if (failedInit) voiceError(id);
        }
    }

    private boolean failedInit;
    private void playPending() {
        failedInit = !speechReady;
        if (waitingText == null) return;
        String text = waitingText;
        waitingText = null;
        Locale locale = "ja".equals(waitingLanguage) ? Locale.JAPAN : Locale.US;
        if (!speechReady || speech.setLanguage(locale) < TextToSpeech.LANG_AVAILABLE ||
                speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, String.valueOf(waitingId)) == TextToSpeech.ERROR) {
            voiceError(waitingId);
        }
    }

    private void stopVoice() {
        generation = -1;
        waitingText = null;
        if (speechReady) speech.stop();
    }

    // Only local lesson content is loaded. Restrict the bridge to short prompts and numbered assets.
    public final class LessonSpeech {
        @JavascriptInterface public String clip(String reading) {
            if (reading == null || !reading.matches("ja[0-9]{3}")) return "";
            try (InputStream stream = getAssets().open("audio/" + reading + ".mp3");
                 ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) bytes.write(buffer, 0, count);
                return "data:audio/mpeg;base64," + Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP);
            } catch (IOException missing) {
                return "";
            }
        }

        @JavascriptInterface public void say(String value, String language, int id) {
            if (value == null || value.length() > 160) return;
            if (!"ja".equals(language) && !"en".equals(language)) return;
            runOnUiThread(() -> speak(value, language, id));
        }

        @JavascriptInterface public void stop() {
            runOnUiThread(() -> stopVoice());
        }
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(24, 56, 55));
        browser = new WebView(this);
        setContentView(browser);
        if (android.os.Build.VERSION.SDK_INT >= 35) {
            browser.setOnApplyWindowInsetsListener((view, insets) -> {
                android.graphics.Insets bars = insets.getInsets(
                    android.view.WindowInsets.Type.systemBars() |
                    android.view.WindowInsets.Type.displayCutout() |
                    android.view.WindowInsets.Type.ime());
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return insets;
            });
        }
        WebSettings settings = browser.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setBlockNetworkLoads(true);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        browser.addJavascriptInterface(new LessonSpeech(), "LessonSpeech");
        browser.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        browser.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton("Continue", (dialog, which) -> result.confirm())
                    .setNegativeButton("Cancel", (dialog, which) -> result.cancel())
                    .setOnCancelListener(dialog -> result.cancel()).show();
                return true;
            }
        });
        try (InputStream input = getAssets().open("index.html");
             ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
            byte[] chunk = new byte[8192];
            int count;
            while ((count = input.read(chunk)) != -1) buffer.write(chunk, 0, count);
            browser.loadDataWithBaseURL("https://kotoba.invalid/", buffer.toString("UTF-8"),
                                         "text/html", "UTF-8", null);
        } catch (IOException ex) {
            throw new IllegalStateException("Unable to open the bundled lesson", ex);
        }
    }

    @Override
    public void onBackPressed() {
        browser.evaluateJavascript("document.querySelector('[data-act=pause]')?.click()", value -> {
            if (isFinishing()) return;
            moveTaskToBack(true);
        });
    }

    @Override
    protected void onPause() {
        stopVoice();
        browser.evaluateJavascript("window.stopAudio && stopAudio()", null);
        super.onPause();
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        if (speech != null) speech.shutdown();
        browser.removeJavascriptInterface("LessonSpeech");
        browser.destroy();
        super.onDestroy();
    }
}
