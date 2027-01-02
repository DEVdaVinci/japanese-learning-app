// Run against a trusted local candidate: node android-bridge-check.cjs --apk PATH
// Requires JDK 17+, CHROME and playwright-core (or PLAYWRIGHT_CORE).
// Executes extracted MainActivity methods on the JVM with Android API doubles.
// No SDK, persistent browser profile, live permissions, network or device.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const {join, resolve} = require('node:path')
const {tmpdir} = require('node:os')
const {spawnSync} = require('node:child_process')
const {parseArgs} = require('node:util')
const origin = 'https://kotoba.invalid/'

function fixture(apk) {
  const host = fs.readFileSync(join(__dirname,'android/MainActivity.java'),'utf8').replaceAll('\r','')
  for (const statement of [
    'return lessonAsset(request.getUrl());', 'settings.setDomStorageEnabled(true);',
    'settings.setBlockNetworkLoads(true);', 'settings.setAllowContentAccess(false);',
    'settings.setAllowFileAccess(false);', 'settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);',
    'browser.addJavascriptInterface(new StudyPhoto(), "StudyPhoto");',
    'browser.addJavascriptInterface(exports, "StudyDocuments");',
    'frame-src \'none\'', 'img-src \'self\' data: blob:', 'EXTRA_LOCAL_ONLY, true',
    'browser.loadUrl(LESSON_URL);', 'if (request.isForMainFrame()) return lessonDocument(request.getUrl());',
    'browser.addJavascriptInterface(new LessonSpeech(), "LessonSpeech");'
  ]) assert(host.includes(statement),'Review WebView setup: '+statement)
  assert.match(host,/boolean shouldOverrideUrlLoading\([^)]*\)\s*\{\s*return true;\s*\}/)
  // Fail closed if the selected method is renamed, duplicated or reformatted.
  function method(name) {
    const found = [...host.matchAll(new RegExp('^( +)(?:@\\w+ )?((?:public|private) (?:static )?\\w+ '+name+
      '\\([^\\n]*\\) \\{[\\s\\S]*?\\n\\1\\})','gm'))]
    assert.equal(found.length,1,'Review Java fixture extraction for '+name)
    return found[0][2]
  }
  const methods = ['audioAsset','clip','isLessonOrigin','offlinePage','lessonDocument','lessonAsset',
    'isMicrophoneRequest','grantRecordingIfFocused','denyRecording','onPermissionRequest',
    'onPermissionRequestCanceled'].map(method)
  const source = `
import java.io.*;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.zip.*;

class BridgeFixture {
    ${host.match(/private static final String LESSON_(?:HOST|URL) = .*;/g).join('\n')}
    ${methods.join('\n')}
    static class Uri {
        URI uri;
        Uri(String url) { uri = URI.create(url); }
        public String toString() { return uri.toString(); }
        String getScheme() { return uri.getScheme(); }
        String getEncodedAuthority() { return uri.getRawAuthority(); }
        String getPath() { return uri.getPath(); }
    }
    static class WebResourceResponse {
        int status;
        String type;
        InputStream stream;
        WebResourceResponse(String type, String enc, InputStream stream) {
            this(type, enc, 200, null, null, stream);
        }
        WebResourceResponse(String type, String enc, int status, String reason, Object headers, InputStream stream) {
            this.type = type; this.status = status; this.stream = stream;
        }
    }
    static class Base64 {
        static int NO_WRAP = 2;
        static String encodeToString(byte[] bytes, int flags) {
            return java.util.Base64.getEncoder().encodeToString(bytes);
        }
    }
    ZipFile apk;
    BridgeFixture getAssets() { return this; }
    InputStream open(String path) throws IOException {
        ZipEntry entry = apk.getEntry("assets/" + path);
        if (entry == null) throw new FileNotFoundException(path);
        return apk.getInputStream(entry);
    }

    static class PermissionRequest {
        static final String RESOURCE_AUDIO_CAPTURE = "audio";
        final String[] resources;
        final Uri uri;
        String result = "pending";
        PermissionRequest(String url, String... values) { uri = new Uri(url); resources = values; }
        String[] getResources() { return resources; }
        Uri getOrigin() { return uri; }
        void grant(String[] what) {
            assert result.equals("pending") && Arrays.equals(what, new String[]{"audio"});
            result = "granted";
        }
        void deny() { assert result.equals("pending"); result = "denied"; }
    }
    static class Manifest { static class permission { static String RECORD_AUDIO = "mic"; } }
    static class PackageManager { static int PERMISSION_GRANTED = 0; }
    int RECORD_PERMISSION = 43;
    PermissionRequest recording;
    boolean destroyed, recordPermissionPending, permissionPending, resumed = true, focused = true, permitted;
    Object recognizer;
    boolean hasWindowFocus() { return focused; }
    boolean isFinishing() { return false; }
    int checkSelfPermission(String permission) { return permitted ? 0 : -1; }
    void requestPermissions(String[] permissions, int code) { assert code == RECORD_PERMISSION; }

    void permissions() {
        for (PermissionRequest bad : List.of(new PermissionRequest("https://example.invalid/", "audio"),
                new PermissionRequest(LESSON_URL, "audio", "video"), new PermissionRequest(LESSON_URL, "video"))) {
            onPermissionRequest(bad);
            assert bad.result.equals("denied");
        }
        PermissionRequest canceled = new PermissionRequest(LESSON_URL, "audio");
        onPermissionRequest(canceled);
        assert recording == canceled && recordPermissionPending;
        onPermissionRequestCanceled(canceled);
        permitted = true;
        recordPermissionPending = false;
        grantRecordingIfFocused();
        assert recording == null && canceled.result.equals("pending");
        permitted = false;
        PermissionRequest retry = new PermissionRequest(LESSON_URL, "audio");
        onPermissionRequest(retry);
        onPermissionRequestCanceled(canceled);
        focused = false;
        permitted = true;
        recordPermissionPending = false;
        grantRecordingIfFocused();
        assert recording == retry && retry.result.equals("pending");
        focused = true;
        grantRecordingIfFocused();
        assert recording == null && retry.result.equals("granted");
        permitted = false;
        PermissionRequest stopped = new PermissionRequest(LESSON_URL, "audio");
        onPermissionRequest(stopped);
        denyRecording();
        assert stopped.result.equals("denied") && recording == null;
    }

    void verify() throws IOException {
        assert LESSON_URL.equals("${origin}");
        permissions();
        for (String url : List.of("http://" + LESSON_HOST + "/study.js", LESSON_URL + "index.html",
                "https://" + LESSON_HOST + ".invalid/study.js", "https://x@" + LESSON_HOST + "/study.js",
                "https://" + LESSON_HOST + ":8080/study.js", "file:///study.js",
                LESSON_URL + "missing.js", LESSON_URL + "/study.js", LESSON_URL + "%2e%2e/study.js")) {
            assert lessonDocument(new Uri(url)).status == 404 : url;
            WebResourceResponse result = lessonAsset(new Uri(url));
            assert result.status == 404 && result.stream == null : url;
        }
        for (String key : Arrays.asList(null, "", "study.js", "audio/ja001.mp3?x", "audio/lesson/missing.mp3",
                "audio/../study.js", "../audio/ja001.mp3", "https://example.invalid/ja001.mp3"))
            assert clip(key).isEmpty();
        try (InputStream input = open("index.html")) {
            String html = new String(input.readAllBytes(), StandardCharsets.UTF_8);
            WebResourceResponse frame = lessonDocument(new Uri(LESSON_URL));
            assert frame.status == 200 && "text/html".equals(frame.type);
            assert lessonDocument(new Uri(LESSON_URL + "?extra")).status == 404;
            String page = new String(frame.stream.readAllBytes(), StandardCharsets.UTF_8);
            assert page.contains("Content-Security-Policy") && page.contains("study.js");
            assert lessonAsset(new Uri(LESSON_URL)).status == 404;
            assert !page.equals(offlinePage(html));
            print("index.html", "text/html; charset=utf-8", page.getBytes(StandardCharsets.UTF_8));
        }
        Map<String,String> mime = Map.of("js","application/javascript","css","text/css","webmanifest",
            "application/manifest+json","png","image/png","mp3","audio/mpeg","json","application/json","svg","image/svg+xml");
        for (ZipEntry entry : Collections.list(apk.entries())) {
            if (!entry.getName().startsWith("assets/") || entry.isDirectory()) continue;
            String key = entry.getName().substring(7);
            String type = mime.get(key.substring(key.lastIndexOf('.')+1));
            WebResourceResponse response = lessonAsset(new Uri(LESSON_URL + key));
            if (type == null) { assert response.status == 404 : key; continue; }
            assert response.status == 200 && response.type.equals(type) : key;
            try (InputStream actual = response.stream; InputStream expected = apk.getInputStream(entry)) {
                byte[] bytes = actual.readAllBytes();
                assert bytes.length > 0 && Arrays.equals(bytes, expected.readAllBytes()) : key;
                if (type.equals("audio/mpeg")) {
                    String url = "data:audio/mpeg;base64," + java.util.Base64.getEncoder().encodeToString(bytes);
                    assert url.equals(clip(key)) : key;
                    if (key.startsWith("audio/ja")) assert url.equals(clip(key.substring(6,11))) : key;
                }
                print(key, type, bytes);
            }
        }
    }
    void print(String key, String type, byte[] bytes) {
        System.out.println(key + "\\t" + type + "\\t" + java.util.Base64.getEncoder().encodeToString(bytes));
    }
    public static void main(String[] args) throws Exception {
        if (!BridgeFixture.class.desiredAssertionStatus()) throw new IllegalStateException("Assertions required");
        try (ZipFile file = new ZipFile(args[0])) {
            BridgeFixture test = new BridgeFixture();
            test.apk = file;
            test.verify();
        }
    }
}
`
  const java = [process.env.JAVA_HOME && join(process.env.JAVA_HOME,'bin',process.platform==='win32'?'java.exe':'java'),
    'C:/Program Files/Android/Android Studio/jbr/bin/java.exe'].find(file=>file && fs.existsSync(file)) || 'java'
  const dir = fs.mkdtempSync(join(tmpdir(),'jla-bridge-'))
  const path = join(dir,'BridgeFixture.java')
  try {
    fs.writeFileSync(path,source,{flag:'wx'})
    const proc = spawnSync(java,['-ea',path,resolve(apk)],{encoding:'utf8',maxBuffer:96*1024*1024})
    if (proc.error) throw proc.error
    assert.equal(proc.status,0,proc.stderr)
    const files = new Map()
    for (const line of proc.stdout.trim().split(/\r?\n/)) {
      const [key,contentType,b64] = line.split('\t')
      assert(key && contentType && b64 && !files.has(key), 'Unexpected fixture output: '+key)
      files.set(key,{contentType,body:Buffer.from(b64,'base64')})
    }
    return files
  } finally {
    if (fs.existsSync(path)) fs.unlinkSync(path)
    fs.rmdirSync(dir)
  }
}

console.log(fixture(process.argv[3]).size)
