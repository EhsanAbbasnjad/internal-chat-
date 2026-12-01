'use client';

import { useEffect, useRef, useState } from 'react';
import { Download, FileText, Image as ImageIcon, Mic, Square } from 'lucide-react';
import { api, IconButton } from './ui';

export const uploadLimit = 5 * 1024 * 1024;

export function messageId() {
  return Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');
}

export function fileLabel(attachment) {
  if (attachment.type.startsWith('image/')) return 'Photo';
  if (attachment.type.startsWith('audio/')) return 'Voice message';
  return attachment.name;
}

export function messagePreview(message) {
  if (message.deletedAt) return 'Message deleted';
  return message.text || (message.attachment ? fileLabel(message.attachment) : '');
}

export function usePhotoPreview(file) {
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    if (!file?.type.startsWith('image/')) return;
    const url = URL.createObjectURL(file);
    setPreview({ file, url });
    return () => URL.revokeObjectURL(url);
  }, [file]);
  return preview?.file === file ? preview.url : null;
}

export async function sendMessage(room, { text, requestId, replyTo, file, voice }) {
  let attachment;
  if (file) {
    const url = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = () => reject(new Error('Could not read the file.'));
      reader.readAsDataURL(file);
    });
    attachment = { name: file.name, data: url.split(',')[1], voice };
  }
  return api(`/messages/${room}`, { method: 'POST', body: { text, requestId, replyTo, attachment } });
}

export function MessageMedia({ message, room, compact = false }) {
  const attachment = message.attachment;
  if (!attachment || message.deletedAt) return null;
  const url = `/api/messages/${room}/${message.id}/attachment`;
  const image = attachment.type.startsWith('image/');
  const voice = attachment.type.startsWith('audio/');
  if (image && !compact)
    return (
      <a
        className="message-image"
        href={url}
        target="_blank"
        rel="noreferrer"
        aria-label={`${attachment.name} preview`}
      >
        <img src={url} alt={attachment.name} loading="lazy" />
      </a>
    );
  if (voice && !compact)
    return <audio className="voice-player" src={url} controls preload="none" aria-label="Voice message" />;
  const Icon = image ? ImageIcon : voice ? Mic : FileText;
  return (
    <a className="file-link" href={`${url}?download=1`} aria-label={`Download ${attachment.name}`}>
      <Icon size={18} aria-hidden="true" />
      <span dir="auto">{attachment.name}</span>
      <Download size={15} aria-hidden="true" />
    </a>
  );
}

export function VoiceRecorder({ disabled, maxAttachmentBytes, onComplete, onError, onBusyChange }) {
  const [recording, setRecording] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const resources = useRef({ active: false, pending: false, stream: null, recorder: null, timer: null });

  useEffect(() => {
    const state = resources.current;
    state.active = true;
    return () => {
      state.active = false;
      clearInterval(state.timer);
      if (state.recorder?.state === 'recording') state.recorder.stop();
      state.stream?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  async function begin() {
    const state = resources.current;
    if (state.pending || state.recorder?.state === 'recording') return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder !== 'function') {
      onError('Voice recording requires microphone access on localhost or HTTPS.');
      return;
    }
    state.pending = true;
    onBusyChange(true);
    setWaiting(true);
    onError('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!state.active) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      state.stream = stream;
      const mimeType = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((type) =>
        MediaRecorder.isTypeSupported(type),
      );
      const recorder = new MediaRecorder(stream, {
        ...(mimeType && { mimeType }),
        audioBitsPerSecond: 64000,
      });
      state.recorder = recorder;
      const chunks = [];
      let failed = false;
      recorder.ondataavailable = ({ data }) => {
        if (data.size) chunks.push(data);
      };
      recorder.onerror = () => {
        failed = true;
        if (state.active) onError('Could not record a voice message.');
      };
      recorder.onstop = () => {
        clearInterval(state.timer);
        stream.getTracks().forEach((track) => track.stop());
        if (!state.active) return;
        setRecording(false);
        onBusyChange(false);
        if (failed || !chunks.length) return;
        const type = recorder.mimeType.split(';')[0];
        const extension = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a' }[type];
        if (!extension) return onError('This browser could not create a supported voice message.');
        const file = new File(chunks, `voice-message.${extension}`, { type });
        if (file.size > maxAttachmentBytes) {
          return onError(`This recording is larger than ${maxAttachmentBytes / 1024 ** 2} MB.`);
        }
        onComplete(file);
      };
      recorder.start();
      setElapsed(0);
      setRecording(true);
      const started = Date.now();
      state.timer = setInterval(() => {
        const seconds = Math.floor((Date.now() - started) / 1000);
        setElapsed(Math.min(seconds, 90));
        if (seconds >= 90 && recorder.state === 'recording') recorder.stop();
      }, 250);
    } catch {
      state.stream?.getTracks().forEach((track) => track.stop());
      if (state.active) onError('Could not access the microphone.');
    } finally {
      state.pending = false;
      if (state.active) {
        setWaiting(false);
        if (state.recorder?.state !== 'recording') onBusyChange(false);
      }
    }
  }

  return recording ? (
    <button
      type="button"
      className="voice-stop"
      aria-label="Stop recording"
      onClick={() => {
        if (resources.current.recorder.state === 'recording') resources.current.recorder.stop();
      }}
    >
      <Square size={13} aria-hidden="true" />
      {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}
    </button>
  ) : (
    <IconButton icon={Mic} label="Record voice message" disabled={disabled || waiting} onClick={begin} />
  );
}
