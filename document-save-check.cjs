// Synthetic Chromium renderer and JVM provider doubles. No device or actual files selected.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const {spawnSync} = require('node:child_process')
const origin = 'https://kotoba.invalid'
const host = fs.readFileSync(path.join(__dirname, 'android/MainActivity.java'), 'utf8').replaceAll('\r','')

function nativeTest() {
  assert(host.includes('browser.addJavascriptInterface(exports, "StudyDocuments")'))
  assert(host.includes('exports.selected(status, data)'))
  assert(host.includes('exports.shutdown()'))
  const manifest = fs.readFileSync(path.join(__dirname,'android/AndroidManifest.xml'),'utf8')
  assert.doesNotMatch(manifest,/android\.permission\.(?:INTERNET|READ_MEDIA_AUDIO|READ_EXTERNAL_STORAGE|MANAGE_EXTERNAL_STORAGE)/)
  assert(host.includes('settings.setBlockNetworkLoads(true)'))
  assert(host.includes('settings.setAllowFileAccess(false)'))
  assert(host.includes('settings.setAllowContentAccess(false)'))
  const selector = host.slice(host.indexOf('    private static String[] documentTypes('),
    host.indexOf('    @Override protected void onActivityResult('))
  const chooser = host.slice(host.indexOf('            @Override public boolean onShowFileChooser('),
    host.indexOf('            @Override public void onPermissionRequest('))
  const selection = host.slice(host.indexOf('        if (code == PICK_DOCUMENT) {'),
    host.indexOf('        if (code != PICK_IMAGE'))
  assert(selector.includes('selectedDocument(') && chooser.includes('ACTION_OPEN_DOCUMENT'))
  assert(selection.includes('finishDocument(null)'))
  const code = host.slice(host.indexOf('    private static int exportLimit('),
    host.indexOf('    private static boolean isLessonOrigin('))
  assert(code.includes('ACTION_CREATE_DOCUMENT'))
  // Run the actual writer with an in-memory provider, including close errors.
  const source = `
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
class MainActivity {
    static final String LESSON_URL = "https://kotoba.invalid/";
    static final int CREATE_DOCUMENT = 46, RESULT_OK = -1;
    boolean destroyed, resumed = true, recordPermissionPending, permissionPending;
    Object recording, recognizer;
    PhotoReader photoReader;
    interface PhotoCallback { void result(String text, String error); }
    interface PhotoReader { void read(MainActivity owner, Uri uri, PhotoCallback callback); }
    BlockingQueue<String> reports=new LinkedBlockingQueue<>();
    void photoResult(String text, String error) { reports.add(text.isEmpty() ? "rejected" : text); }
    ValueCallback<Uri[]> documentCallback;
    String[] requestedTypes;
    static final int PICK_DOCUMENT=45;
    ${host.match(/private static final String WORKBOOK = .*;/)[0]}
    interface ValueCallback<T> { void onReceiveValue(T value); }
    static class WebChromeClient {
        static class FileChooserParams {
            static final int MODE_OPEN=0;
            int mode;
            boolean capture;
            String[] types;
            FileChooserParams(String... types) { this.types=types; }
            int getMode() { return mode; }
            boolean isCaptureEnabled() { return capture; }
            String[] getAcceptTypes() { return types; }
        }
    }
    boolean isFinishing() { return false; }
    boolean hasWindowFocus() { return true; }
    BlockingQueue<Runnable> ui=new LinkedBlockingQueue<>();
    boolean deferUi;
    void runOnUiThread(Runnable work) { if (deferUi) ui.add(work); else work.run(); }
    @interface JavascriptInterface {}
    static class android { static class os { static class Process {
        static int myPid() { return 1; }
        static int myUid() { return 2; }
    }}}
    static class Base64 {
        static int NO_WRAP = 2;
        static byte[] decode(String text, int mode) { return java.util.Base64.getDecoder().decode(text); }
    }
    static class Uri {
        String scheme = "content";
        String getScheme() { return scheme; }
        String getAuthority() { return "synthetic"; }
    }
    static class Intent {
        static final String ACTION_OPEN_DOCUMENT="open", EXTRA_MIME_TYPES="types";
        static final int FLAG_GRANT_READ_URI_PERMISSION=1;
        String[] types;
        boolean multi;
        static final String ACTION_CREATE_DOCUMENT="create", CATEGORY_OPENABLE="openable",
            EXTRA_TITLE="title", EXTRA_LOCAL_ONLY="local";
        static final int FLAG_GRANT_WRITE_URI_PERMISSION=2;
        String name, type; boolean local; int flags=2;
        Uri uri = new Uri();
        Intent(String action) {
            assert ACTION_CREATE_DOCUMENT.equals(action) || ACTION_OPEN_DOCUMENT.equals(action);
            if (ACTION_OPEN_DOCUMENT.equals(action)) flags=0;
        }
        Intent addCategory(String category) { assert category.equals(CATEGORY_OPENABLE); return this; }
        Intent setType(String mime) { type=mime; return this; }
        Intent putExtra(String key, String value) { assert key.equals(EXTRA_TITLE); name=value; return this; }
        Intent putExtra(String key, boolean value) { assert key.equals(EXTRA_LOCAL_ONLY); local=value; return this; }
        Intent putExtra(String key,String[] value) { assert key.equals(EXTRA_MIME_TYPES); types=value; return this; }
        Intent addFlags(int value) { flags|=value; return this; }
        Object getClipData() { return multi ? this : null; }
        int getFlags() { return flags; }
        Uri getData() { return uri; }
    }
    static class DocumentsContract {
        static boolean isDocumentUri(MainActivity a, Uri uri) { return a.document; }
    }
    static class PackageManager { static final int PERMISSION_GRANTED = 0; }
    boolean document=true, failClose;
    int grant, prompts, opens;
    int checkUriPermission(Uri uri, int pid, int uid, int mode) { assert mode==1 || mode==2; return grant; }
    int reads, promptsToOpen;
    String providerType="audio/mpeg";
    boolean providerUnavailable;
    byte[] previewBytes;
    int previewReads, previewClosed;
    boolean previewFailure;
    InputStream openInputStream(Uri uri) throws IOException {
        previewReads++;
        if (previewFailure) throw new IOException("synthetic read error");
        if (previewBytes==null) return null;
        return new ByteArrayInputStream(previewBytes) {
            public void close() {
                assert pos<=8*1024*1024+1;
                previewClosed++;
            }
        };
    }
    String getType(Uri uri) {
        reads++;
        if (providerUnavailable) throw new SecurityException("provider unavailable");
        return providerType;
    }
    void startActivityForResult(Intent picker, int code) {
        if (code==PICK_DOCUMENT) {
            assert picker.local && picker.flags==Intent.FLAG_GRANT_READ_URI_PERMISSION;
            assert "audio/mpeg".equals(picker.type) ||
                "*/*".equals(picker.type) && (Arrays.equals(picker.types,new String[]{"audio/mpeg"}) ||
                    Arrays.equals(picker.types,new String[]{"image/jpeg","image/png"}));
            promptsToOpen++;
            return;
        }
        assert code==CREATE_DOCUMENT && picker.local && picker.name!=null && picker.type!=null;
        prompts++;
    }
    WebView browser=new WebView();
    String url=LESSON_URL;
    String getUrl() { return url; }
    BlockingQueue<String> replies=new LinkedBlockingQueue<>();
    void expect(String status) throws Exception {
        String message=replies.poll(3,TimeUnit.SECONDS);
        assert message!=null && message.contains("'"+status+"'") : message;
    }
    ByteArrayOutputStream bytes=new ByteArrayOutputStream();
    MainActivity getContentResolver() { return this; }
    OutputStream openOutputStream(Uri uri,String mode) {
        assert mode.equals("wt");
        opens++;
        return new FilterOutputStream(bytes) {
            public void close() throws IOException { if (failClose) throw new IOException(); super.close(); }
        };
    }
    ${code}
    ${selector}
    class WebView extends WebChromeClient {
        String getUrl() { return url; }
        void evaluateJavascript(String js, Object callback) { replies.add(js); }
        ${chooser.replace('@Override public boolean onShowFileChooser','public boolean onShowFileChooser')}
    }
    WebView picker=browser;
    StudyDocuments exports=new StudyDocuments();
    void selectionResult(int code,int status,Intent data) {
        ${selection}
    }
    void verifyPicker() throws Exception {
        String[] mp3={"audio/mpeg"};
        for (String request : List.of(".mp3", "audio/mpeg"))
            assert Arrays.equals(documentTypes(new WebChromeClient.FileChooserParams(request)),mp3);
        assert documentTypes(new WebChromeClient.FileChooserParams(".mp3","audio/mpeg"))==null;
        assert documentTypes(new WebChromeClient.FileChooserParams(".json","audio/mpeg"))==null;
        for (String request : List.of("", "*/*", "audio/*", "audio/mp3", "text/html",
                "audio/mpeg,.json", ".txt,.mp3", "audio/*,.mp3", "audio/mpeg,text/html",
                ".mp3,audio/mpeg", "audio/mpeg,", ",.mp3", "audio/mpeg;codecs=mp3"))
            assert documentTypes(new WebChromeClient.FileChooserParams(request))==null : request;
        WebChromeClient.FileChooserParams audio=new WebChromeClient.FileChooserParams("audio/mpeg");
        audio.capture=true;
        assert documentTypes(audio)==null;
        audio.capture=false;
        audio.mode=1;
        assert documentTypes(audio)==null;
        audio.mode=0;
        BlockingQueue<Optional<Uri[]>> received=new LinkedBlockingQueue<>();
        ValueCallback<Uri[]> callback=uris->received.add(Optional.ofNullable(uris));
        url="https://kotoba.invalid.example/";
        assert !picker.onShowFileChooser(picker,callback,audio);
        url=LESSON_URL;
        assert picker.onShowFileChooser(picker,callback,audio);
        assert promptsToOpen==1;
        Intent result=new Intent("open");
        result.flags=Intent.FLAG_GRANT_READ_URI_PERMISSION;
        // Even a cancelled result carrying a URI must neither query it nor return it.
        selectionResult(PICK_DOCUMENT,0,result);
        assert received.remove().isEmpty() && documentCallback==null && requestedTypes==null;
        assert reads==0 && opens==0 && replies.isEmpty();
        selectionResult(PICK_DOCUMENT,RESULT_OK,result);
        assert received.isEmpty() && reads==0;
        for (String type : Arrays.asList(null, "audio/wav", "audio/*", "application/octet-stream",
                "audio/mpeg; codecs=mp3", "text/html", "audio/mpeg")) {
            providerType=type;
            assert picker.onShowFileChooser(picker,callback,audio);
            selectionResult(PICK_DOCUMENT,RESULT_OK,result);
            Optional<Uri[]> response=received.poll(3,TimeUnit.SECONDS);
            assert response!=null;
            if ("audio/mpeg".equals(type)) {
                assert response.get().length==1 && response.get()[0]==result.uri;
            } else assert response.isEmpty();
        }
        result.multi=true;
        assert selectedDocument(result,mp3)==null;
        result.multi=false;
        result.flags=0;
        assert selectedDocument(result,mp3)==null;
        result.flags=1;
        result.uri.scheme="file";
        assert selectedDocument(result,mp3)==null;
        result.uri.scheme="content";
        grant=-1;
        assert selectedDocument(result,mp3)==null;
        grant=0;
        exports.shutdown();
    }
    void verifyPreview() throws Exception {
        String[] preview={"image/jpeg","image/png"};
        WebChromeClient.FileChooserParams page=new WebChromeClient.FileChooserParams("image/jpeg,image/png");
        assert Arrays.equals(documentTypes(page),preview);
        assert Arrays.equals(documentTypes(new WebChromeClient.FileChooserParams("image/png","image/jpeg")),preview);
        for (String request : List.of("image/*","image/jpeg",".png","image/png,image/heic",
                "image/jpeg,image/png,.json",".mp3,image/png","text/plain,image/png",
                "image/jpeg,image/png,", "image/jpeg,image/jpeg", "image/jpeg,image/png,image/*"))
            assert documentTypes(new WebChromeClient.FileChooserParams(request))==null : request;
        page.capture=true;
        assert documentTypes(page)==null;
        page.capture=false;
        page.mode=1;
        assert documentTypes(page)==null;
        page.mode=0;
        Intent result=new Intent("open");
        result.flags=Intent.FLAG_GRANT_READ_URI_PERMISSION;
        BlockingQueue<Optional<Uri[]>> received=new LinkedBlockingQueue<>();
        ValueCallback<Uri[]> callback=uris->received.add(Optional.ofNullable(uris));
        int queried=reads;
        assert picker.onShowFileChooser(picker,callback,page);
        selectionResult(PICK_DOCUMENT,0,result);
        assert received.remove().isEmpty() && reads==queried && previewReads==0;
        for (String type : Arrays.asList(null,"image/*","image/webp","image/svg+xml","image/heic",
                "application/octet-stream","text/html")) {
            providerType=type;
            assert selectedDocument(result,preview)==null;
        }
        providerType="image/png";
        grant=-1;
        assert selectedDocument(result,preview)==null;
        grant=0;
        result.uri.scheme="file";
        assert selectedDocument(result,preview)==null;
        result.uri.scheme="https";
        assert selectedDocument(result,preview)==null;
        result.uri.scheme="content";
        result.multi=true;
        assert selectedDocument(result,preview)==null;
        result.multi=false;
        document=false;
        assert selectedDocument(result,preview)==null;
        document=true;
        assert previewReads==0;
        assert selectedDocument(result,preview)==null;
        previewFailure=true;
        assert selectedDocument(result,preview)==null;
        previewFailure=false;
        byte[] png={(byte)137,80,78,71,13,10,26,10};
        byte[] jpeg={(byte)255,(byte)216,(byte)255,(byte)224,0,16,74,70};
        for (byte[] header : List.of(png,jpeg)) {
            providerType=header==png ? "image/jpeg" : "image/png";
            previewBytes=header;
            assert selectedDocument(result,preview)==null;
            providerType=header==png ? "image/png" : "image/jpeg";
            for (int length : new int[]{0,7,8*1024*1024,8*1024*1024+64}) {
                previewBytes=Arrays.copyOf(header,length);
                assert picker.onShowFileChooser(picker,callback,page);
                selectionResult(PICK_DOCUMENT,RESULT_OK,result);
                Optional<Uri[]> response=received.poll(3,TimeUnit.SECONDS);
                assert response!=null;
                if (length==8*1024*1024) {
                    assert response.get().length==1 && response.get()[0]==result.uri;
                } else assert response.isEmpty();
            }
        }
        assert previewClosed==10;
        previewBytes=null;
    }
    void verifyPhotos() throws Exception {
        Intent result=new Intent("open");
        result.flags=Intent.FLAG_GRANT_READ_URI_PERMISSION;
        PhotoReader reader=(activity,uri,callback)->{
            assert uri==result.uri;
            reports.add("decoded");
        };
        photoReader=reader;
        deferUi=true;
        for (String type : Arrays.asList(null, "image/*", "audio/mpeg", "application/json",
                "text/html", "image/jpeg", "image/png", "image/heic")) {
            providerType=type;
            validatePhoto(result,reader);
            ui.poll(3,TimeUnit.SECONDS).run();
            assert reports.remove().equals(type!=null && List.of("image/jpeg","image/png","image/heic").contains(type)
                ? "decoded" : "rejected") : type;
        }
        providerUnavailable=true;
        validatePhoto(result,reader);
        ui.poll(3,TimeUnit.SECONDS).run();
        assert reports.remove().equals("rejected");
        providerUnavailable=false;
        result.flags=0;
        int previous=reads;
        validatePhoto(result,reader);
        ui.poll(3,TimeUnit.SECONDS).run();
        assert reports.remove().equals("rejected") && reads==previous;
        // Cancel after provider resolution, before recognition begins.
        result.flags=Intent.FLAG_GRANT_READ_URI_PERMISSION;
        validatePhoto(result,reader);
        Runnable delivery=ui.poll(3,TimeUnit.SECONDS);
        photoReader=null;
        delivery.run();
        assert reports.isEmpty();
        deferUi=false;
    }
    void verify() throws Exception {
        verifyPicker();
        verifyPreview();
        verifyPhotos();
        StudyDocuments bridge=new StudyDocuments();
        String id="1234567890abcdef1234567890abcdef", json="application/json", name="study-summary.json";
        try {
            assert exportLimit("jla-progress-abcdefghijklmnop1234-_AB.jla","application/octet-stream")==16*1024*1024;
            String archive="japanese-voice-archive.json";
            int archiveLimit=49*1024*1024;
            assert exportLimit(archive,json)==archiveLimit-1;
            assert exportLimit("jla-study-2026-05-08T09-01-57-100Z.json",json)>0;
            assert exportLimit("jla-damaged-2026-05-08T09-01-57-100Z.json",json)>0;
            assert exportLimit("../study-summary.json",json)==0;
            assert exportLimit(name,"text/html")==0;
            url="https://kotoba.invalid.example/";
            bridge.begin(id,name,json,3);
            url=LESSON_URL;
            bridge.begin(id,name,json,Integer.MAX_VALUE);
            expect("unavailable");
            assert prompts==0;
            // The import limit is exclusive. Probe the byte counts without allocating audio.
            bridge.begin(id,archive,json,archiveLimit);
            expect("unavailable");
            assert prompts==0;
            bridge.begin(id,archive,json,archiveLimit-1);
            assert prompts==1;
            bridge.selected(0,null);
            expect("cancelled");
            assert opens==0;
            bridge.begin(id,name,json,3);
            bridge.selected(0,null);
            expect("cancelled");
            Intent result=new Intent("create");
            bridge.begin(id,name,json,3);
            bridge.abort(id);
            bridge.selected(RESULT_OK,result);
            expect("cancelled");
            assert opens==0;
            for (int i=0;i<4;i++) {
                result.flags=i==0 ? 0 : 2;
                result.uri.scheme=i==1 ? "file" : "content";
                document=i!=2;
                grant=i==3 ? -1 : 0;
                bridge.begin(id,name,json,3);
                bridge.selected(RESULT_OK,result);
                expect("failed");
            }
            assert opens==0;
            grant=0;
            bridge.begin(id,name,json,3);
            bridge.selected(RESULT_OK,result);
            expect("next");
            bridge.append(id,1,"YWJj");
            expect("failed");
            assert bytes.size()==0;
            failClose=true;
            bridge.begin(id,name,json,3);
            bridge.selected(RESULT_OK,result);
            expect("next");
            bridge.append(id,0,"YWJj");
            expect("failed");
            failClose=false;
            bytes.reset();
            byte[] block=new byte[128*1024];
            bridge.begin(id,name,json,block.length+3);
            bridge.selected(RESULT_OK,result);
            expect("next");
            bridge.append(id,0,java.util.Base64.getEncoder().encodeToString(block));
            expect("next");
            bridge.append(id,block.length,"YWJj");
            expect("saved");
            assert bytes.size()==block.length+3 && bytes.toByteArray()[block.length+2]=='c';
        } finally { bridge.shutdown(); }
    }
    public static void main(String[] args) throws Exception { new MainActivity().verify(); }
}
`
  const java = [process.env.JAVA_HOME && path.join(process.env.JAVA_HOME,'bin',process.platform==='win32'?'java.exe':'java'),
    'C:/Program Files/Android/Android Studio/jbr/bin/java.exe'].find(p=>p && fs.existsSync(p)) || 'java'
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'jla-save-'))
  const file = path.join(dir,'MainActivity.java')
  try {
    fs.writeFileSync(file,source,{flag:'wx'})
    const run = spawnSync(java,['-ea',file],{encoding:'utf8',timeout:30000})
    if (run.error) throw run.error
    assert.equal(run.status,0,run.stderr)
  } finally {
    fs.unlinkSync(file)
    fs.rmdirSync(dir)
  }
}

async function browserTest() {
  const {chromium} = require(process.env.PLAYWRIGHT_CORE || 'playwright-core')
  const browser = await chromium.launch({executablePath:process.env.CHROME})
  try {
    const page = await browser.newPage({serviceWorkers:'block'})
    page.setDefaultTimeout(5000)
    await page.route('**/*', route => {
      if (route.request().url() !== origin+'/') return route.abort()
      return route.fulfill({contentType:'text/html',body:'<a download="japanese-voice-archive.json">Save</a><button>Summary</button>'})
    })
    await page.goto(origin)
    await page.evaluate(() => {
      window.calls = []
      window.StudyDocuments = {
        begin:(id,name,type,size)=>calls.push({id,name,type,size}),
        append:(id,start,bytes)=>calls.push({id,start,bytes}),
        abort:()=>{throw Error('unexpected abort')}
      }
      window.fetch=()=>{throw Error('unexpected fetch')}
      document.querySelector('button').onclick=()=>{
        const a=document.createElement('a')
        a.download='study-summary.json'
        a.href=URL.createObjectURL(new Blob(['{}'], {type:'application/json'}))
        document.body.append(a)
        a.click()
        a.remove()
      }
    })
    await page.addScriptTag({path:path.join(__dirname,'document-save.js')})
    const link = page.locator('a')
    await link.evaluate(a => { a.href='https://elsewhere.invalid/data' })
    await link.click()
    assert.equal(await page.evaluate(()=>calls.length),0)
    const input = 'あいう'.repeat(40000)
    await link.evaluate((a,value) => {
      a.href=URL.createObjectURL(new Blob([value], {type:'application/json'}))
    },input)
    await link.click()
    const start = await page.evaluate(() => calls[0])
    assert.equal(start.name,'japanese-voice-archive.json')
    assert.equal(start.size,Buffer.byteLength(input))
    await link.evaluate(a=>URL.revokeObjectURL(a.href))
    const result = status => page.evaluate(({id,status})=>studyDocumentResult(id,status),{id:start.id,status})
    const chunks=[]
    for(let start=0;start<Buffer.byteLength(input);start+=128*1024) {
      await result('next')
      const part = await page.evaluate(()=>calls.at(-1))
      assert.equal(part.start,start)
      chunks.push(Buffer.from(part.bytes,'base64'))
    }
    assert.equal(Buffer.concat(chunks).toString(),input)
    await result('saved')
    assert.match(await page.getByRole('status').innerText(),/saved/)
    await link.click()
    assert.match(await page.getByRole('status').innerText(),/new copy/)
    await page.locator('button').click()
    const preview = await page.evaluate(()=>calls.at(-1))
    assert.equal(preview.name,'study-summary.json')
    const callCount = await page.evaluate(()=>calls.length)
    await page.evaluate(async id=>{
      await studyDocumentResult(id,'cancelled')
      await studyDocumentResult(id,'next')
    },preview.id)
    assert.equal(await page.evaluate(()=>calls.length),callCount,'a stale acknowledgement sent data after cancellation')
    assert.match(await page.getByRole('status').innerText(),/cancelled/)
  } finally { await browser.close() }
}

nativeTest()
console.log('PASS Android picker, photo validation and local document export (JVM doubles)')
if (!process.argv.includes('--jvm-only')) browserTest().then(()=>console.log('PASS bounded local Blob export'))
  .catch(error=>{console.error(error);process.exitCode=1})
