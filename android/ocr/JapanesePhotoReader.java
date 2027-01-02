package io.github.devdavinci.japaneselearninggap;

import android.app.Activity;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.ImageDecoder;
import android.graphics.Matrix;
import android.media.ExifInterface;
import android.net.Uri;
import android.os.Build;
import android.os.ParcelFileDescriptor;
import android.util.Size;
import com.google.android.gms.tasks.Tasks;
import com.google.mlkit.vision.common.InputImage;
import com.google.mlkit.vision.text.TextRecognition;
import com.google.mlkit.vision.text.TextRecognizer;
import com.google.mlkit.vision.text.japanese.JapaneseTextRecognizerOptions;
import java.io.IOException;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public final class JapanesePhotoReader implements MainActivity.PhotoReader {
    private static final int MAX_EDGE = 2560;
    // A canceled ML Kit task can still be reading its bitmap. Serialize decodes so
    // a second pick cannot allocate another full image before the first finishes.
    private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(
        runnable -> new Thread(runnable, "Japanese photo OCR"));
    private volatile boolean canceled;

    @Override public void cancel() {
        canceled = true;
    }

    @Override public void read(Activity owner, Uri photo, MainActivity.PhotoCallback callback) {
        WORKER.execute(() -> {
            if (canceled) return;
            String text = "";
            String error = "";
            Bitmap bitmap = null;
            try {
                if (photo == null || !"content".equals(photo.getScheme()) ||
                        photo.getAuthority() == null || photo.getAuthority().isEmpty()) {
                    throw new IOException("Expected a local content URI");
                }
                bitmap = openPhoto(owner, photo);
                if (canceled) return;
                InputImage image = InputImage.fromBitmap(bitmap, 0);
                try (TextRecognizer reader = TextRecognition.getClient(new JapaneseTextRecognizerOptions.Builder().build())) {
                    if (canceled) return;
                    text = Tasks.await(reader.process(image)).getText().trim();
                }
                if (text.isEmpty()) error = "No text found. Try a clearer crop or type the text.";
            } catch (InterruptedException interrupted) {
                // The recognizer may still hold the image. Let it release the pixels.
                bitmap = null;
                Thread.currentThread().interrupt();
                error = "Photo recognition interrupted. Choose the photo again.";
            } catch (IOException | ExecutionException | RuntimeException | LinkageError | OutOfMemoryError failure) {
                error = "Unable to read this image. Try a smaller local photo or type the text.";
            } finally {
                if (bitmap != null) bitmap.recycle();
            }
            if (canceled) return;
            String result = error.isEmpty() ? text : "";
            String message = error;
            owner.runOnUiThread(() -> {
                if (!canceled && !owner.isFinishing() && !owner.isDestroyed()) callback.result(result, message);
            });
        });
    }

    private Bitmap openPhoto(Activity owner, Uri photo) throws IOException {
        if (Build.VERSION.SDK_INT < 28) return openLegacyPhoto(owner, photo);
        // Decode with EXIF orientation applied. Bound the long edge before allocating pixels.
        ImageDecoder.Source source = ImageDecoder.createSource(owner.getContentResolver(), photo);
        return ImageDecoder.decodeBitmap(source, (decoder, info, ignored) -> {
            decoder.setAllocator(ImageDecoder.ALLOCATOR_SOFTWARE);
            Size size = info.getSize();
            int longest = Math.max(size.getWidth(), size.getHeight());
            if (longest > MAX_EDGE) {
                float scale = (float) MAX_EDGE / longest;
                decoder.setTargetSize(Math.max(1, Math.round(size.getWidth() * scale)),
                                      Math.max(1, Math.round(size.getHeight() * scale)));
            }
        });
    }

    // Android 8 lacks ImageDecoder. Use the same local descriptor for orientation,
    // bounds and sampled pixels. A provider that cannot rewind fails without an
    // unbounded fallback decode or an extra copy in the learner's storage.
    private Bitmap openLegacyPhoto(Activity owner, Uri photo) throws IOException {
        try (ParcelFileDescriptor file = owner.getContentResolver().openFileDescriptor(photo, "r")) {
            if (file == null) throw new IOException("Unavailable photo");
            ExifInterface exif = new ExifInterface(file.getFileDescriptor());
            int orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
            BitmapFactory.Options options = new BitmapFactory.Options();
            options.inJustDecodeBounds = true;
            BitmapFactory.decodeFileDescriptor(file.getFileDescriptor(), null, options);
            if (options.outWidth < 1 || options.outHeight < 1) throw new IOException("Invalid image");
            options.inSampleSize = 1;
            int longest = Math.max(options.outWidth, options.outHeight);
            while (longest > (long) MAX_EDGE * options.inSampleSize) options.inSampleSize *= 2;
            if (canceled) return null;
            options.inJustDecodeBounds = false;
            Bitmap raw = BitmapFactory.decodeFileDescriptor(file.getFileDescriptor(), null, options);
            if (raw == null) throw new IOException("Image decode failed");
            Matrix transform = new Matrix();
            switch (orientation) {
                case ExifInterface.ORIENTATION_FLIP_HORIZONTAL: transform.setScale(-1, 1); break;
                case ExifInterface.ORIENTATION_FLIP_VERTICAL: transform.setScale(1, -1); break;
                case ExifInterface.ORIENTATION_ROTATE_90: transform.setRotate(90); break;
                case ExifInterface.ORIENTATION_ROTATE_180: transform.setRotate(180); break;
                case ExifInterface.ORIENTATION_ROTATE_270: transform.setRotate(270); break;
                case ExifInterface.ORIENTATION_TRANSPOSE: transform.setRotate(90); transform.postScale(-1, 1); break;
                case ExifInterface.ORIENTATION_TRANSVERSE: transform.setRotate(-90); transform.postScale(-1, 1); break;
                default: return raw;
            }
            Bitmap rotated = null;
            try {
                rotated = Bitmap.createBitmap(raw, 0, 0, raw.getWidth(), raw.getHeight(), transform, true);
                return rotated;
            } finally {
                if (rotated != raw) raw.recycle();
            }
        }
    }
}
