package com.dictaai.app;

import android.content.Context;
import android.media.MediaRecorder;

import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;

/**
 * Gravação do teclado: AAC mono 16 kHz num arquivo temporário do cache.
 * O arquivo nunca fica guardado: é apagado ao cancelar, quando a gravação é curta demais
 * e logo depois de lido para envio à IA.
 */
final class ImeRecorder {
    /** Abaixo disso não há fala útil para enviar */
    private static final int MIN_BYTES = 1000;

    private final File file;
    private MediaRecorder recorder;

    ImeRecorder(Context ctx) {
        file = new File(ctx.getCacheDir(), "ime_rec.aac");
    }

    /** Começa a gravar; lança exceção se o microfone estiver ocupado ou indisponível */
    void start() throws Exception {
        try {
            recorder = new MediaRecorder();
            recorder.setAudioSource(MediaRecorder.AudioSource.VOICE_RECOGNITION);
            recorder.setOutputFormat(MediaRecorder.OutputFormat.AAC_ADTS);
            recorder.setAudioEncoder(MediaRecorder.AudioEncoder.AAC);
            recorder.setAudioChannels(1);
            recorder.setAudioSamplingRate(16000);
            recorder.setAudioEncodingBitRate(32000);
            recorder.setOutputFile(file.getAbsolutePath());
            recorder.prepare();
            recorder.start();
        } catch (Exception e) {
            release();
            throw e;
        }
    }

    /** Volume atual de 0 a 1 (0 se não estiver gravando) */
    float level() {
        if (recorder == null) return 0f;
        try {
            return Math.min(1f, recorder.getMaxAmplitude() / 12000f);
        } catch (Exception e) {
            return 0f;
        }
    }

    /** Para a gravação; devolve true se há áudio suficiente para enviar (senão já apaga) */
    boolean stop() {
        release();
        boolean enough = file.length() >= MIN_BYTES;
        if (!enough) delete();
        return enough;
    }

    /** Descarta a gravação */
    void cancel() {
        release();
        delete();
    }

    /** Lê o áudio gravado e apaga o arquivo (pode rodar fora da thread principal) */
    byte[] readAndDelete() throws IOException {
        try {
            byte[] b = new byte[(int) file.length()];
            FileInputStream in = new FileInputStream(file);
            try {
                int off = 0, n;
                while (off < b.length && (n = in.read(b, off, b.length - off)) > 0) off += n;
            } finally {
                in.close();
            }
            return b;
        } finally {
            delete();
        }
    }

    private void release() {
        if (recorder != null) {
            try { recorder.stop(); } catch (Exception ignored) {}
            try { recorder.release(); } catch (Exception ignored) {}
            recorder = null;
        }
    }

    private void delete() {
        if (file.exists() && !file.delete()) file.deleteOnExit();
    }
}
