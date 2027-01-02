package io.github.devdavinci.japaneselearninggap;

import android.app.Activity;
import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.provider.DocumentsContract;
import android.webkit.ValueCallback;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import org.json.JSONArray;
import org.json.JSONObject;
import org.json.JSONException;
import java.util.ArrayList;
import android.webkit.JavascriptInterface;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.util.Base64;
import java.util.Locale;
import java.util.Set;
import java.util.UUID;
import android.os.Bundle;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebChromeClient;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.app.AlertDialog;
import android.graphics.Color;

import java.io.IOException;
import java.io.DataInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.io.ByteArrayOutputStream;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class MainActivity extends Activity {
    private static final String LESSON_HOST = "kotoba.invalid";
    private static final String LESSON_URL = "https://" + LESSON_HOST + "/";
    private static final int SPEECH_PERMISSION = 42;
    private static final int RECORD_PERMISSION = 43;
    private static final int PICK_IMAGE = 44;
    private static final int PICK_DOCUMENT = 45;
    private static final int CREATE_DOCUMENT = 46;
    private static final String WORKBOOK = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    private ValueCallback<Uri[]> documentCallback;
    private String[] requestedTypes;
    private final StudyDocuments exports = new StudyDocuments();
    private PermissionRequest recording;
    private boolean recordPermissionPending;
    private boolean resumed;
    private PhotoReader photoReader;
    private AlertDialog photoProgress;
    private WebView browser;
    private TextToSpeech speech;
    private boolean speechReady;
    private boolean destroyed;
    private int generation;
    private String activeUtterance;
    private boolean utteranceStarted;
    private String waitingText;
    private String waitingLanguage;
    private int waitingId;
    private SpeechRecognizer recognizer;
    private int request = -1;
    private boolean permissionPending;

    private void cancelListening() {
        request = -1;
        permissionPending = false;
        if (recognizer != null) {
            recognizer.destroy();
            recognizer = null;
        }
    }

    private void transcript(int id, Bundle results, String error) {
        if (destroyed || request != id) return;
        cancelListening();
        JSONArray choices = new JSONArray();
        if (results != null) {
            ArrayList<String> text = results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            float[] scores = results.getFloatArray(SpeechRecognizer.CONFIDENCE_SCORES);
            if (text != null) for (int i = 0; i < Math.min(5, text.size()); i++) {
                try {
                    JSONObject item = new JSONObject().put("text", text.get(i));
                    if (scores != null && scores.length > i && scores[i] >= 0 && scores[i] <= 1)
                        item.put("score", scores[i]);
                    choices.put(item);
                } catch (JSONException ignored) { }
            }
        }
        browser.evaluateJavascript("heard(" + id + "," + choices.toString() + "," +
            JSONObject.quote(error) + ")", null);
    }

    private void listenOnce(String language, int id) {
        if (destroyed) return;
        if (!resumed || !hasWindowFocus() || recording != null || recordPermissionPending ||
                permissionPending || id < 0) {
            browser.evaluateJavascript("heard(" + id + ",[],'Return to the lesson and try again.')", null);
            return;
        }
        cancelListening();
        request = id;
        try {
            if (android.os.Build.VERSION.SDK_INT < 31 ||
                    !SpeechRecognizer.isOnDeviceRecognitionAvailable(this)) {
                transcript(id, null, "On-device recognition unavailable. Type instead.");
                return;
            }
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                permissionPending = true;
                requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, SPEECH_PERMISSION);
                return;
            }
            recognizer = SpeechRecognizer.createOnDeviceSpeechRecognizer(this);
            recognizer.setRecognitionListener(new RecognitionListener() {
                public void onResults(Bundle results) { transcript(id, results, ""); }
                public void onError(int code) {
                    transcript(id, null, "No transcript. Check your offline language pack or type instead.");
                }
                public void onReadyForSpeech(Bundle params) {}
                public void onBeginningOfSpeech() {}
                public void onRmsChanged(float rms) {}
                public void onBufferReceived(byte[] buffer) {}
                public void onEndOfSpeech() {}
                public void onPartialResults(Bundle partial) {}
                public void onEvent(int type, Bundle params) {}
            });
            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, language);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5);
            recognizer.startListening(intent);
        } catch (RuntimeException unavailable) {
            transcript(id, null, "Speech unavailable. Try again or type instead.");
        }
    }

    @Override public void onRequestPermissionsResult(int code, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(code, permissions, results);
        boolean allowed = permissions.length == 1 && Manifest.permission.RECORD_AUDIO.equals(permissions[0]) &&
            results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (code == RECORD_PERMISSION && recordPermissionPending) {
            recordPermissionPending = false;
            // The Android permission activity may return before our window regains focus.
            if (allowed) grantRecordingIfFocused();
            else if (recording != null) {
                denyRecording();
                explainMicrophoneSettings();
            }
            return;
        }
        if (code != SPEECH_PERMISSION || !permissionPending) return;
        transcript(request, null, allowed ? "Microphone enabled. Tap Speak to begin." :
            "Microphone permission denied. Type instead or enable it in Settings.");
        if (!allowed) explainMicrophoneSettings();
    }

    private void explainMicrophoneSettings() {
        if (destroyed || isFinishing() || shouldShowRequestPermissionRationale(Manifest.permission.RECORD_AUDIO))
            return;
        Intent settings = new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            Uri.fromParts("package", getPackageName(), null));
        new AlertDialog.Builder(this)
            .setTitle("Microphone access is off")
            .setMessage("You can keep studying by typing. To record or use on-device dictation, " +
                "open Permissions in app settings and allow Microphone while using the app.")
            .setPositiveButton("App settings", (dialog, which) -> {
                try {
                    startActivity(settings);
                } catch (android.content.ActivityNotFoundException unavailable) {
                    android.widget.Toast.makeText(this, "Open Settings, then Apps and Permissions.",
                        android.widget.Toast.LENGTH_LONG).show();
                }
            })
            .setNegativeButton("Keep studying", null).show();
    }

    private boolean isMicrophoneRequest(PermissionRequest pending) {
        String[] resources = pending.getResources();
        return isLessonOrigin(pending.getOrigin()) && resources.length == 1 &&
            PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resources[0]);
    }

    private void grantRecordingIfFocused() {
        if (recording == null || recordPermissionPending || !resumed || !hasWindowFocus()) return;
        PermissionRequest pending = recording;
        recording = null;
        if (destroyed || isFinishing() || !isMicrophoneRequest(pending) ||
                checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            pending.deny();
            return;
        }
        pending.grant(new String[] { PermissionRequest.RESOURCE_AUDIO_CAPTURE });
    }

    private void denyRecording() {
        PermissionRequest pending = recording;
        recording = null;
        if (pending != null) pending.deny();
    }

    // The stock SDK build has no ML Kit classpath. The Gradle build supplies this reader.
    public interface PhotoReader {
        void read(Activity owner, Uri photo, PhotoCallback callback);
        default void cancel() {}
    }

    public interface PhotoCallback {
        void result(String text, String error);
    }

    public final class StudyPhoto {
        @JavascriptInterface public void pick() {
            runOnUiThread(() -> {
                if (destroyed || isFinishing() || !LESSON_URL.equals(browser.getUrl()) || photoReader != null) return;
                if (documentCallback != null || exports.current != null) {
                    photoResult("", "Finish choosing a document first.");
                    return;
                }
                if (!hasWindowFocus()) {
                    photoResult("", "Return to the app and choose a photo again.");
                    return;
                }
                try {
                    photoReader = Class.forName(MainActivity.class.getPackage().getName() + ".JapanesePhotoReader")
                        .asSubclass(PhotoReader.class).getDeclaredConstructor().newInstance();
                } catch (ReflectiveOperationException | LinkageError | RuntimeException unavailable) {
                    photoResult("", "Photo recognition requires the Android build with Japanese OCR.");
                    return;
                }
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .setType("image/*");
                try {
                    startActivityForResult(picker, PICK_IMAGE);
                } catch (RuntimeException unavailable) {
                    photoResult("", "Unable to open the photo picker. Try typing the text.");
                }
            });
        }
    }

    private static String[] documentTypes(WebChromeClient.FileChooserParams params) {
        if (params.getMode() != WebChromeClient.FileChooserParams.MODE_OPEN || params.isCaptureEnabled()) return null;
        String[] accepted = params.getAcceptTypes();
        if (accepted == null || accepted.length == 0) return null;
        // Personal examples use a single local MP3. A mixed media/document
        // request must never broaden the course import picker's allowlist.
        boolean plain = false;
        boolean jpeg = false, png = false;
        int count = 0;
        for (String group : accepted) {
            if (group == null) return null;
            for (String part : group.split(",", -1)) {
                String type = part.trim().toLowerCase(Locale.ROOT);
                count++;
                if (type.equals("image/jpeg")) jpeg = true;
                else if (type.equals("image/png")) png = true;
                else if (type.startsWith("image/")) return null;
                if (type.equals("audio/mpeg") || type.equals(".mp3")) {
                    if (accepted.length != 1 || group.contains(",")) return null;
                    return new String[] {"audio/mpeg"};
                }
            }
        }
        // WebView may pass the preview's exact pair as one group or two.
        // OCR continues to use the dedicated photo picker and decoder.
        if (jpeg || png) return count == 2 && jpeg && png
                ? new String[] {"image/jpeg", "image/png"} : null;
        for (String group : accepted) {
            for (String type : group.split(",")) {
                switch (type.trim().toLowerCase(Locale.ROOT)) {
                    case ".txt": case ".text": case ".tab": case "text/plain":
                        plain = true;
                        break;
                    case ".json": case "application/json":
                        return new String[] {"application/json", "text/json", "text/plain"};
                    case ".csv": case ".tsv": case ".xlsx": case "text/csv":
                    case "text/tab-separated-values": case WORKBOOK:
                        return new String[] {"text/plain", "text/csv", "text/tab-separated-values",
                            "application/csv", "application/vnd.ms-excel", WORKBOOK, "application/octet-stream"};
                    case ".jla": case "application/octet-stream":
                        return new String[] {"application/octet-stream", "text/plain"};
                }
            }
        }
        return plain ? new String[] {"text/plain"} : null;
    }

    private void finishDocument(Uri uri) {
        ValueCallback<Uri[]> callback = documentCallback;
        documentCallback = null;
        requestedTypes = null;
        if (callback != null) callback.onReceiveValue(uri == null ? null : new Uri[] {uri});
    }

    private Uri grantedDocument(Intent data) {
        if (data == null || data.getClipData() != null ||
                (data.getFlags() & Intent.FLAG_GRANT_READ_URI_PERMISSION) == 0) return null;
        Uri uri = data.getData();
        if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null ||
                uri.getAuthority().isEmpty() || checkUriPermission(uri, android.os.Process.myPid(),
                    android.os.Process.myUid(), Intent.FLAG_GRANT_READ_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED ||
                !DocumentsContract.isDocumentUri(this, uri)) return null;
        return uri;
    }

    private Uri selectedDocument(Intent data, String[] types) {
        Uri uri = grantedDocument(data);
        if (uri == null) return null;
        String mime = getContentResolver().getType(uri);
        for (String allowed : types) {
            if (!allowed.equalsIgnoreCase(mime)) continue;
            if (allowed.startsWith("image/") && !validPreviewImage(uri, allowed)) return null;
            return uri;
        }
        return null;
    }

    // A provider's reported length can be absent or inaccurate. Check the
    // signature and read at most 8 MiB plus one byte on the validation worker.
    // Pass only the original temporary document grant to the file input.
    private boolean validPreviewImage(Uri uri, String mime) {
        final int limit = 8 * 1024 * 1024;
        try (InputStream source = getContentResolver().openInputStream(uri)) {
            if (source == null) return false;
            long signature = new DataInputStream(source).readLong();
            if ("image/jpeg".equals(mime) ? (signature >>> 40) != 0xffd8ffL :
                    signature != 0x89504e470d0a1a0aL) return false;
            byte[] buffer = new byte[16384];
            int remaining = limit - 8;
            while (remaining > 0) {
                int read = source.read(buffer, 0, Math.min(remaining, buffer.length));
                if (read < 0) return true;
                if (read == 0) return false;
                remaining -= read;
            }
            return source.read() == -1;
        } catch (IOException | RuntimeException unavailable) {
            return false;
        }
    }

    // Picker filters are hints. Validate the grant and the returned provider
    // type before sending a document to the image decoder. Provider lookups
    // run off the UI thread so the recognition dialog remains cancellable.
    private void validatePhoto(Intent data, PhotoReader active) {
        new Thread(() -> {
            Uri photo = null;
            try {
                Uri uri = grantedDocument(data);
                String mime = uri == null ? null : getContentResolver().getType(uri);
                if (mime != null && mime.matches("(?i)image/[a-z0-9][a-z0-9.+_-]*")) photo = uri;
            } catch (RuntimeException unavailable) {
                // The selected document may already be unavailable.
            }
            Uri selected = photo;
            runOnUiThread(() -> {
                if (destroyed || active != photoReader) return;
                if (isFinishing() || !LESSON_URL.equals(browser.getUrl())) {
                    photoResult("", "");
                } else if (selected == null) {
                    photoResult("", "Choose a local image file and try again.");
                } else {
                    try {
                        active.read(this, selected, (text, error) -> runOnUiThread(() -> {
                            if (photoReader == active) photoResult(text, error);
                        }));
                    } catch (RuntimeException | LinkageError unavailable) {
                        photoResult("", "Photo recognition unavailable. Try typing the text.");
                    }
                }
            });
        }, "Study photo validation").start();
    }

    @Override protected void onActivityResult(int code, int status, Intent data) {
        super.onActivityResult(code, status, data);
        if (code == CREATE_DOCUMENT) {
            exports.selected(status, data);
            return;
        }
        if (code == PICK_DOCUMENT) {
            if (destroyed || documentCallback == null) return;
            if (status != RESULT_OK || isFinishing()) {
                finishDocument(null);
                return;
            }
            // A document provider can block while resolving the returned MIME type.
            ValueCallback<Uri[]> pending = documentCallback;
            String[] types = requestedTypes;
            new Thread(() -> {
                Uri selection = null;
                try {
                    selection = selectedDocument(data, types);
                } catch (RuntimeException unavailable) {
                    // Invalid result or inaccessible provider.
                }
                Uri result = selection;
                runOnUiThread(() -> {
                    if (destroyed || pending != documentCallback) return;
                    finishDocument(!isFinishing() && LESSON_URL.equals(browser.getUrl()) ? result : null);
                });
            }, "Study document validation").start();
            return;
        }
        if (code != PICK_IMAGE || destroyed || photoReader == null) return;
        if (isFinishing() || !LESSON_URL.equals(browser.getUrl())) {
            photoResult("", "");
            return;
        }
        if (status != RESULT_OK) {
            photoResult("", "Photo selection canceled.");
        } else {
            PhotoReader active = photoReader;
            photoProgress = new AlertDialog.Builder(this)
                .setTitle("Reading Japanese text")
                .setMessage("Recognizing text on this device. You can edit the result before importing it.")
                .setNegativeButton(android.R.string.cancel, (dialog, which) -> {
                    if (photoReader == active) photoResult("", "Photo recognition canceled.");
                })
                .setOnCancelListener(dialog -> {
                    if (photoReader == active) photoResult("", "Photo recognition canceled.");
                })
                .show();
            validatePhoto(data, active);
        }
    }

    private void photoResult(String text, String error) {
        if (destroyed) return;
        if (photoReader != null) photoReader.cancel();
        photoReader = null;
        if (photoProgress != null) {
            photoProgress.dismiss();
            photoProgress = null;
        }
        if (isFinishing() || !LESSON_URL.equals(browser.getUrl())) return;
        browser.evaluateJavascript("window.photoResult && window.photoResult(" +
            JSONObject.quote(text) + "," + JSONObject.quote(error) + ")", null);
    }

    private void voiceError(int id) {
        if (!destroyed && id == generation) {
            activeUtterance = null;
            browser.evaluateJavascript("voiceError(" + id + ")", null);
        }
    }

    private void speak(String text, String language, int id) {
        if (destroyed || !resumed) return;
        generation = id;
        activeUtterance = null;
        waitingText = text;
        waitingLanguage = language;
        waitingId = id;
        if (speech == null) {
            speech = new TextToSpeech(this, status -> runOnUiThread(() -> {
                if (destroyed) return;
                speechReady = status == TextToSpeech.SUCCESS;
                if (speechReady) {
                    speech.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override public void onStart(String token) {
                            runOnUiThread(() -> {
                                if (destroyed || !resumed || utteranceStarted ||
                                        !token.equals(activeUtterance) || waitingId != generation) return;
                                utteranceStarted = true;
                                browser.evaluateJavascript("window.Study?.speechStarted(" + generation + ")", null);
                            });
                        }
                        @Override public void onDone(String token) {
                            runOnUiThread(() -> {
                                if (destroyed || !resumed || !token.equals(activeUtterance) ||
                                        waitingId != generation) return;
                                activeUtterance = null;
                                if (!utteranceStarted) {
                                    voiceError(generation);
                                    return;
                                }
                                browser.evaluateJavascript("window.Study?.speechEnded(" + generation + ")", null);
                            });
                        }
                        @Override public void onStop(String token, boolean interrupted) {
                            // Explicit stop and replacement retire the old token before this callback.
                            onError(token);
                        }
                        @Override public void onError(String token) {
                            runOnUiThread(() -> {
                                if (token.equals(activeUtterance)) voiceError(generation);
                            });
                        }
                    });
                }
                playPending();
            }));
        } else {
            if (speechReady || failedInit) playPending();
        }
    }

    private boolean failedInit;
    // setLanguage alone can select an online default. Only pass text to an installed
    // offline voice in the requested language, even when a network voice is preferred.
    private boolean useLocalVoice(Locale locale) {
        Set<Voice> voices = speech.getVoices();
        if (voices == null) return false;
        Voice selected = null;
        for (Voice voice : voices) {
            if (voice.isNetworkConnectionRequired() ||
                    !locale.getLanguage().equals(voice.getLocale().getLanguage()) ||
                    voice.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)) continue;
            if (selected == null) selected = voice;
            if (locale.equals(voice.getLocale())) {
                selected = voice;
                break;
            }
        }
        if (selected == null || speech.setVoice(selected) != TextToSpeech.SUCCESS) return false;
        Voice actual = speech.getVoice();
        return actual != null && selected.getName().equals(actual.getName()) &&
            locale.getLanguage().equals(actual.getLocale().getLanguage()) && !actual.isNetworkConnectionRequired();
    }

    private void playPending() {
        failedInit = !speechReady;
        if (waitingText == null) return;
        String text = waitingText;
        waitingText = null;
        Locale locale = "ja".equals(waitingLanguage) ? Locale.JAPAN : Locale.US;
        try {
            if (speechReady && useLocalVoice(locale)) {
                // JS playback IDs can repeat after reload. Match the exact native request too.
                activeUtterance = UUID.randomUUID().toString();
                utteranceStarted = false;
                if (speech.speak(text, TextToSpeech.QUEUE_FLUSH, null, activeUtterance) == TextToSpeech.SUCCESS)
                    return;
            }
        } catch (RuntimeException unavailable) {
            // Some engines disappear or reject a voice while settings are changing.
        }
        voiceError(waitingId);
    }

    private void stopVoice() {
        generation = -1;
        activeUtterance = null;
        waitingText = null;
        if (speechReady) speech.stop();
    }

    private static String audioAsset(String clip) {
        if (clip == null) return null;
        if (clip.matches("ja[0-9]{3}")) return "audio/" + clip + ".mp3";
        if (clip.matches("audio/lesson/[a-z0-9-]+\\.mp3") || clip.matches("audio/ja[0-9]{3}\\.mp3"))
            return clip;
        return null;
    }

    // Accept numbered native clips and exact relative paths from course-audio.js.
    public final class LessonSpeech {
        @JavascriptInterface public void listen(String language, int id) {
            if (!"ja-JP".equals(language) && !"en-US".equals(language)) return;
            runOnUiThread(() -> listenOnce(language, id));
        }

        @JavascriptInterface public void cancel() {
            runOnUiThread(() -> cancelListening());
        }

        @JavascriptInterface public String clip(String reading) {
            String path = audioAsset(reading);
            if (path == null) return "";
            try (InputStream stream = getAssets().open(path);
                 ByteArrayOutputStream bytes = new ByteArrayOutputStream()) {
                byte[] buffer = new byte[8192];
                int count;
                while ((count = stream.read(buffer)) != -1) bytes.write(buffer, 0, count);
                if (bytes.size() == 0) return "";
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

    // Only the system picker supplies a destination. The page passes a display
    // name and bounded chunks, never a path, destination URI or download URL.
    private static int exportLimit(String name, String mime) {
        final int mib = 1024 * 1024;
        if (name == null || name.length() > 96) return 0;
        if ("application/json".equals(mime)) {
            // Allow for Base64 audio and the surrounding JSON metadata.
            if (name.equals("japanese-voice-archive.json")) return 49 * mib - 1;
            if (name.equals("study-summary.json") ||
                    name.matches("jla-(study|damaged)-[0-9TZ-]{1,40}\\.json")) return 32 * mib;
        }
        if ("application/octet-stream".equals(mime) &&
                name.matches("jla-progress-[A-Za-z0-9_-]{24}\\.jla")) return 16 * mib;
        return 0;
    }

    private static final class ExportFile {
        final String id;
        final int size;
        boolean choosing = true;
        boolean abandoned;
        boolean waiting;
        int position;
        // Only the single writer thread touches the provider stream.
        OutputStream stream;

        ExportFile(String id, int size) {
            this.id = id;
            this.size = size;
        }

        void close() throws IOException {
            OutputStream output = stream;
            stream = null;
            if (output != null) output.close();
        }
    }

    public final class StudyDocuments {
        private final ExecutorService writer = Executors.newSingleThreadExecutor();
        private ExportFile current;

        private boolean bundled() {
            return !destroyed && !isFinishing() && LESSON_URL.equals(browser.getUrl());
        }

        private void reply(String id, String status) {
            // Only a validated hex ID and constant status labels reach JavaScript.
            if (bundled()) browser.evaluateJavascript("window.studyDocumentResult?.('" +
                id + "','" + status + "')", null);
        }

        private void finish(ExportFile file, String status) {
            if (current != file) return;
            current = null;
            writer.execute(() -> {
                try { file.close(); } catch (IOException | RuntimeException ignored) { }
            });
            reply(file.id, status);
        }

        @JavascriptInterface public void begin(String id, String name, String mime, int size) {
            if (id == null || !id.matches("[0-9a-f]{32}")) return;
            runOnUiThread(() -> {
                if (!bundled()) return;
                if (!resumed || !hasWindowFocus() || current != null || documentCallback != null ||
                        photoReader != null || recording != null || recordPermissionPending ||
                        permissionPending || recognizer != null || size <= 0 || size > exportLimit(name, mime)) {
                    reply(id, "unavailable");
                    return;
                }
                Intent picker = new Intent(Intent.ACTION_CREATE_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType(mime)
                    .putExtra(Intent.EXTRA_TITLE, name)
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true);
                current = new ExportFile(id, size);
                try {
                    startActivityForResult(picker, CREATE_DOCUMENT);
                } catch (RuntimeException unavailable) {
                    finish(current, "unavailable");
                }
            });
        }

        private void selected(int status, Intent result) {
            ExportFile file = current;
            if (file == null || !file.choosing) return;
            file.choosing = false;
            if (file.abandoned || !bundled() || status != RESULT_OK) {
                finish(file, "cancelled");
                return;
            }
            // Providers can block during open, write or close. Acknowledge one
            // chunk at a time so a large recording never queues up in memory.
            writer.execute(() -> {
                try {
                    if (result == null || result.getClipData() != null ||
                            (result.getFlags() & Intent.FLAG_GRANT_WRITE_URI_PERMISSION) == 0)
                        throw new IOException();
                    Uri uri = result.getData();
                    if (uri == null || !"content".equals(uri.getScheme()) || uri.getAuthority() == null ||
                            uri.getAuthority().isEmpty() || !DocumentsContract.isDocumentUri(MainActivity.this, uri) ||
                            checkUriPermission(uri, android.os.Process.myPid(), android.os.Process.myUid(),
                                Intent.FLAG_GRANT_WRITE_URI_PERMISSION) != PackageManager.PERMISSION_GRANTED)
                        throw new IOException();
                    file.stream = getContentResolver().openOutputStream(uri, "wt");
                    if (file.stream == null) throw new IOException();
                    ready(file);
                } catch (IOException | RuntimeException unavailable) {
                    runOnUiThread(() -> finish(file, "failed"));
                }
            });
        }

        private void ready(ExportFile file) {
            runOnUiThread(() -> {
                if (file != current) return;
                if (!bundled()) {
                    finish(file, "failed");
                } else if (file.position == file.size) {
                    finish(file, "saved");
                } else {
                    file.waiting = true;
                    reply(file.id, "next");
                }
            });
        }

        @JavascriptInterface public void append(String id, int offset, String encoded) {
            runOnUiThread(() -> {
                ExportFile file = current;
                if (file == null || !file.id.equals(id) || file.choosing) return;
                int bytes = Math.min(128 * 1024, file.size - file.position);
                if (!bundled() || !file.waiting || offset != file.position || encoded == null ||
                        encoded.length() != ((bytes + 2) / 3) * 4) {
                    finish(file, "failed");
                    return;
                }
                file.waiting = false;
                file.position += bytes;
                writer.execute(() -> {
                    try {
                        byte[] chunk = Base64.decode(encoded, Base64.NO_WRAP);
                        if (chunk.length != bytes) throw new IOException();
                        file.stream.write(chunk);
                        if (offset + bytes == file.size) file.close();
                        ready(file);
                    } catch (IOException | RuntimeException unavailable) {
                        runOnUiThread(() -> finish(file, "failed"));
                    }
                });
            });
        }

        @JavascriptInterface public void abort(String id) {
            runOnUiThread(() -> {
                if (current == null || !current.id.equals(id)) return;
                // Keep the request slot until the picker returns its stale result.
                if (current.choosing) current.abandoned = true;
                else finish(current, "failed");
            });
        }

        private void shutdown() {
            if (current != null) finish(current, "cancelled");
            writer.shutdown();
        }
    }

    private static boolean isLessonOrigin(Uri uri) {
        return uri != null && "https".equals(uri.getScheme()) && LESSON_HOST.equals(uri.getEncodedAuthority());
    }

    // The JavaScript interfaces are visible to every frame. Keep the two inline
    // bootstrap scripts trusted without permitting injected handlers or subframes.
    private static String offlinePage(String html) {
        String nonce = UUID.randomUUID().toString();
        String policy = "<meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; " +
            "script-src 'self' 'nonce-" + nonce + "'; style-src 'self' 'unsafe-inline'; " +
            "img-src 'self' data: blob:; media-src 'self' data: blob:; manifest-src 'self'; " +
            "connect-src 'self'; base-uri 'none'; form-action 'none'; frame-src 'none'\">";
        // Keep the doctype first so WebView uses standards mode.
        int position = html.indexOf("<meta");
        if (position < 0) throw new IllegalStateException("Missing lesson metadata");
        return html.substring(0, position) + policy +
            html.substring(position).replace("<script>", "<script nonce=\"" + nonce + "\">");
    }

    // Keep the stable IndexedDB origin without a data: main-frame load.
    // Only this exact document is served as HTML. All other navigation is denied.
    private WebResourceResponse lessonDocument(Uri uri) {
        if (uri != null && LESSON_URL.equals(uri.toString())) {
            try (InputStream input = getAssets().open("index.html");
                 ByteArrayOutputStream buffer = new ByteArrayOutputStream()) {
                byte[] chunk = new byte[8192];
                int count;
                while ((count = input.read(chunk)) != -1) buffer.write(chunk, 0, count);
                byte[] html = offlinePage(buffer.toString("UTF-8")).getBytes("UTF-8");
                return new WebResourceResponse("text/html", "UTF-8",
                    new java.io.ByteArrayInputStream(html));
            } catch (IOException unavailable) {
                return new WebResourceResponse("text/plain", "UTF-8", 500, "Lesson unavailable", null, null);
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
    }

    // Serve relative scripts and styles from the APK while keeping the existing storage origin.
    private WebResourceResponse lessonAsset(Uri uri) {
        String path = uri.getPath();
        if (isLessonOrigin(uri) && path != null && path.matches("/[a-zA-Z0-9_./-]+") &&
                !path.contains("..") && !path.contains("//")) {
            String type = null;
            if (path.endsWith(".js")) type = "application/javascript";
            else if (path.endsWith(".css")) type = "text/css";
            else if (path.endsWith(".json")) type = "application/json";
            else if (path.endsWith(".webmanifest")) type = "application/manifest+json";
            else if (path.endsWith(".png")) type = "image/png";
            else if (path.endsWith(".svg")) type = "image/svg+xml";
            else if (audioAsset(path.substring(1)) != null) type = "audio/mpeg";
            if (type != null) {
                try {
                    return new WebResourceResponse(type, null, getAssets().open(path.substring(1)));
                } catch (IOException missing) { }
            }
        }
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
    }

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        getWindow().setStatusBarColor(Color.rgb(24, 56, 55));
        browser = new WebView(this);
        browser.setImportantForAutofill(WebView.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        browser.setSaveEnabled(false);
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
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        browser.addJavascriptInterface(new LessonSpeech(), "LessonSpeech");
        browser.addJavascriptInterface(new StudyPhoto(), "StudyPhoto");
        browser.addJavascriptInterface(exports, "StudyDocuments");
        browser.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request.isForMainFrame()) return lessonDocument(request.getUrl());
                return lessonAsset(request.getUrl());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return true;
            }
        });
        browser.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback,
                    FileChooserParams params) {
                if (destroyed || !resumed || isFinishing() || !hasWindowFocus() || view != browser ||
                        !LESSON_URL.equals(view.getUrl()) || exports.current != null ||
                        documentCallback != null || photoReader != null ||
                        recording != null || recordPermissionPending || permissionPending || recognizer != null)
                    return false;
                String[] types = documentTypes(params);
                if (types == null) return false;
                Intent picker = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE)
                    .setType("*/*")
                    .putExtra(Intent.EXTRA_MIME_TYPES, types)
                    .putExtra(Intent.EXTRA_LOCAL_ONLY, true)
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                documentCallback = callback;
                requestedTypes = types;
                try {
                    startActivityForResult(picker, PICK_DOCUMENT);
                } catch (RuntimeException unavailable) {
                    finishDocument(null);
                }
                return true;
            }

            @Override public void onPermissionRequest(PermissionRequest pending) {
                if (destroyed || !resumed || isFinishing() || !hasWindowFocus() || recording != null ||
                        recordPermissionPending || permissionPending || recognizer != null ||
                        !isMicrophoneRequest(pending)) {
                    pending.deny();
                    return;
                }
                recording = pending;
                if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                    grantRecordingIfFocused();
                    return;
                }
                recordPermissionPending = true;
                requestPermissions(new String[] { Manifest.permission.RECORD_AUDIO }, RECORD_PERMISSION);
            }

            @Override public void onPermissionRequestCanceled(PermissionRequest pending) {
                if (recording == pending) recording = null;
            }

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
        browser.loadUrl(LESSON_URL);
    }

    @Override
    public void onBackPressed() {
        browser.evaluateJavascript("(()=>{const modal=document.querySelector('dialog.voice-dialog[open]');" +
            "if(modal){modal.close();return true}document.querySelector('[data-act=pause]')?.click();return false})()", value -> {
            if (destroyed || isFinishing() || "true".equals(value)) return;
            moveTaskToBack(true);
        });
    }

    @Override protected void onResume() {
        super.onResume();
        resumed = true;
        grantRecordingIfFocused();
    }

    @Override public void onWindowFocusChanged(boolean focused) {
        super.onWindowFocusChanged(focused);
        if (focused) grantRecordingIfFocused();
    }

    @Override
    protected void onPause() {
        resumed = false;
        if (recognizer != null) cancelListening();
        stopVoice();
        // Let the user preview an interrupted take, without committing it to storage.
        browser.evaluateJavascript("document.querySelector('dialog.voice-dialog[open] [data-action=stop]:enabled')?.click()", null);
        if (!permissionPending && !recordPermissionPending)
            browser.evaluateJavascript("if(window.stopAudio){stopAudio();cover()}", null);
        super.onPause();
    }

    @Override protected void onStop() {
        denyRecording();
        super.onStop();
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        exports.shutdown();
        finishDocument(null);
        cancelListening();
        if (speech != null) speech.shutdown();
        denyRecording();
        if (photoProgress != null) photoProgress.dismiss();
        if (photoReader != null) photoReader.cancel();
        photoReader = null;
        browser.removeJavascriptInterface("StudyPhoto");
        browser.removeJavascriptInterface("StudyDocuments");
        browser.removeJavascriptInterface("LessonSpeech");
        browser.destroy();
        super.onDestroy();
    }
}
