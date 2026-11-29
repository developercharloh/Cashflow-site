import { useEffect, useRef, useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { upload as uploadBlob } from "@vercel/blob/client";
import { ArrowLeft, Headset, ImagePlus, Loader2, MessageCircle, Send, X } from "lucide-react";
import { Link } from "wouter";
import {
  getGetSupportThreadQueryKey,
  useCreateSupportMessage,
  useGetSupportThread,
} from "@workspace/api-client-react";
import type { SupportMessage } from "@workspace/api-client-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/use-auth";
import { useToast } from "@/hooks/use-toast";
import { SupportMessageImages } from "@/components/support-message-images";

const MAX_SUPPORT_IMAGES = 4;
const MAX_SUPPORT_IMAGE_BYTES = 5 * 1024 * 1024;
const SUPPORT_IMAGE_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function errorMessage(error: unknown) {
  const apiError = error as { data?: { error?: string }; message?: string };
  const message = apiError.data?.error ?? apiError.message ?? "Please try again.";
  if (/<!doctype|<html|internal server error/i.test(message)) {
    return "Support is temporarily unavailable. Please try again shortly.";
  }
  return message;
}

function MessageBubble({ message }: { message: SupportMessage }) {
  const fromSupport = message.authorType === "admin";
  return (
    <div className={`flex ${fromSupport ? "justify-start" : "justify-end"}`}>
      <article className={`max-w-[88%] rounded-2xl px-4 py-3 ${
        fromSupport ? "border border-border bg-card" : "bg-primary text-primary-foreground"
      }`}>
        <p className="mb-1 text-[11px] font-semibold opacity-75">{fromSupport ? "Lipwa Tasks Support" : "You"}</p>
        {message.body && <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.body}</p>}
        <SupportMessageImages messageId={message.id} images={message.images} />
        <time className="mt-2 block text-right text-[10px] opacity-65" dateTime={message.createdAt}>
          {new Date(message.createdAt).toLocaleString()}
        </time>
      </article>
    </div>
  );
}

export default function SupportPage() {
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [uploadingImages, setUploadingImages] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { user } = useAuth();
  const threadQueryKey = [...getGetSupportThreadQueryKey(), user?.id];
  const { data, isLoading, isError, refetch } = useGetSupportThread({
    query: {
      queryKey: threadQueryKey,
      refetchInterval: 15000,
      refetchOnMount: "always",
      enabled: !!user,
    },
  });
  const sendMessage = useCreateSupportMessage();
  const isSending = uploadingImages || sendMessage.isPending;

  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviewUrls(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = body.trim();
    if ((!trimmed && files.length === 0) || isSending) return;
    void (async () => {
      setUploadingImages(true);
      try {
        if (!user?.id && files.length > 0) throw new Error("Sign in again before attaching images.");
        const imagePaths = await Promise.all(files.map(async (file) => {
          const safeName = file.name.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 100) || "image";
          const uploaded = await uploadBlob(
            `uploads/support/${user!.id}/${crypto.randomUUID()}-${safeName}`,
            file,
            {
              access: "private",
              contentType: file.type,
              handleUploadUrl: "/api/support/upload-url",
              clientPayload: JSON.stringify({ name: file.name, size: file.size, contentType: file.type }),
              headers: { Authorization: `Bearer ${localStorage.getItem("token") ?? ""}` },
            },
          );
          return `/objects/${uploaded.pathname}`;
        }));

        sendMessage.mutate(
          {
            data: {
              ...(trimmed ? { body: trimmed } : {}),
              ...(imagePaths.length ? { imagePaths } : {}),
            },
          },
          {
        onSuccess: async () => {
          setBody("");
          setFiles([]);
          await queryClient.invalidateQueries({ queryKey: threadQueryKey });
        },
        onError: (error) => toast({
          title: "Message not sent",
          description: errorMessage(error),
          variant: "destructive",
        }),
          },
        );
      } catch (error) {
        toast({
          title: "Images not sent",
          description: error instanceof Error ? error.message : "Please try again.",
          variant: "destructive",
        });
      } finally {
        setUploadingImages(false);
      }
    })();
  };

  const addImages = (event: React.ChangeEvent<HTMLInputElement>) => {
    const selected = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    const remaining = MAX_SUPPORT_IMAGES - files.length;
    if (selected.length > remaining) {
      toast({ title: "Too many images", description: `Attach up to ${MAX_SUPPORT_IMAGES} images per message.`, variant: "destructive" });
    }
    const accepted = selected.slice(0, Math.max(0, remaining)).filter((file) => {
      if (!SUPPORT_IMAGE_TYPES.has(file.type) || file.size < 1 || file.size > MAX_SUPPORT_IMAGE_BYTES) {
        toast({
          title: "Image not supported",
          description: "Choose JPG, PNG, or WebP images up to 5 MB each.",
          variant: "destructive",
        });
        return false;
      }
      return true;
    });
    if (accepted.length) setFiles((current) => [...current, ...accepted]);
  };

  return (
    <div className="mx-auto flex min-h-[calc(100dvh-136px)] max-w-2xl flex-col px-4 pb-24 pt-5">
      <header className="mb-5">
        <Link href="/profile" className="mb-4 inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" /> Back to account
        </Link>
        <div className="flex items-start gap-3">
          <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary">
            <Headset className="h-5 w-5" />
          </span>
          <div>
            <h1 className="text-2xl font-bold">Contact support</h1>
            <p className="mt-1 text-sm text-muted-foreground">Send us a message and replies will appear here.</p>
          </div>
        </div>
      </header>

      <section aria-label="Support conversation" className="flex min-h-64 flex-1 flex-col rounded-2xl border border-border bg-card/50">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <MessageCircle className="h-4 w-4 text-primary" />
            {data?.thread
              ? data.thread.status === "resolved"
                ? "Resolved · reply to reopen"
                : data.thread.status === "replied"
                  ? "Support replied"
                  : "Conversation"
              : "New conversation"}
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => void refetch()} aria-label="Refresh conversation">
            Refresh
          </Button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-4" aria-live="polite">
          {isLoading ? (
            <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>
          ) : isError ? (
            <div role="alert" className="py-8 text-center">
              <p className="text-sm font-semibold">Your conversation could not be loaded.</p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => void refetch()}>Try again</Button>
            </div>
          ) : data?.messages.length ? (
            data.messages.map((message) => <MessageBubble key={message.id} message={message} />)
          ) : (
            <div className="mx-auto max-w-sm py-10 text-center">
              <MessageCircle className="mx-auto h-8 w-8 text-muted-foreground/60" />
              <p className="mt-3 font-semibold">How can we help?</p>
              <p className="mt-1 text-sm text-muted-foreground">Send your first message to start a private conversation with our support team.</p>
            </div>
          )}
        </div>

        <form onSubmit={submit} className="border-t border-border p-3 sm:p-4">
          <label htmlFor="support-message" className="sr-only">Your message</label>
          <Textarea
            id="support-message"
            value={body}
            onChange={(event) => setBody(event.target.value)}
            maxLength={5000}
            rows={3}
            placeholder="Write your message…"
            className="resize-y bg-background"
            disabled={isSending}
          />
          {files.length > 0 && (
            <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Images ready to send">
              {files.map((file, index) => (
                <div key={`${file.name}-${file.size}-${index}`} className="relative aspect-square overflow-hidden rounded-xl border border-border">
                  <img src={previewUrls[index]} alt={`Selected image ${index + 1}`} className="h-full w-full object-cover" />
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => setFiles((current) => current.filter((_, fileIndex) => fileIndex !== index))}
                    className="absolute right-1 top-1 grid h-7 w-7 place-items-center rounded-full bg-black/75 text-white disabled:opacity-50"
                    aria-label={`Remove image ${index + 1}`}
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          )}
          <input
            ref={fileInput}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={addImages}
            disabled={isSending || files.length >= MAX_SUPPORT_IMAGES}
            aria-label="Choose support images"
          />
          <div className="mt-2 flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="text-xs text-muted-foreground">{body.length.toLocaleString()} / 5,000</span>
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
                disabled={isSending || files.length >= MAX_SUPPORT_IMAGES}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline disabled:opacity-50"
              >
                <ImagePlus className="h-4 w-4" /> Add images
              </button>
            </div>
            <Button type="submit" disabled={(!body.trim() && files.length === 0) || isSending}>
              {isSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
              {uploadingImages ? "Uploading…" : "Send"}
            </Button>
          </div>
          <p className="mt-2 text-[11px] text-muted-foreground">Up to 4 JPG, PNG, or WebP images, 5 MB each. Images are private to you and support.</p>
          {sendMessage.isError && <p role="alert" className="mt-2 text-sm text-destructive">{errorMessage(sendMessage.error)}</p>}
        </form>
      </section>
    </div>
  );
}
