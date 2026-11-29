import { useEffect, useState } from "react";
import { getSupportMessageImage, type SupportMessageImagesItem } from "@workspace/api-client-react";
import { Image, Loader2, X, ZoomIn } from "lucide-react";

type ImageLoader = (messageId: number, index: number) => Promise<Blob>;

const loadImage: ImageLoader = (messageId, index) => getSupportMessageImage(messageId, index);

interface LoadedImage {
  index: number;
  url?: string;
  failed?: boolean;
}

export function SupportMessageImages({
  messageId,
  images,
  fetchImage = loadImage,
}: {
  messageId: number;
  images: SupportMessageImagesItem[];
  fetchImage?: ImageLoader;
}) {
  const imageKey = images.map(({ index }) => index).join(",");
  const [loaded, setLoaded] = useState<LoadedImage[]>([]);
  const [expandedUrl, setExpandedUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const objectUrls: string[] = [];
    const indexes = imageKey ? imageKey.split(",").map(Number) : [];
    setExpandedUrl(null);
    setLoaded(indexes.map((index) => ({ index })));

    void Promise.all(indexes.map(async (index) => {
      try {
        const image = await fetchImage(messageId, index);
        const url = URL.createObjectURL(image);
        if (!active) {
          URL.revokeObjectURL(url);
          return { index, failed: true };
        }
        objectUrls.push(url);
        return { index, url };
      } catch {
        return { index, failed: true };
      }
    })).then((results) => {
      if (active) setLoaded(results);
    });

    return () => {
      active = false;
      objectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [fetchImage, imageKey, messageId]);

  if (!images.length) return null;

  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-3" aria-label="Image attachments">
        {loaded.map((item) => (
          <div key={item.index} className="overflow-hidden rounded-xl border border-current/15">
            {item.url ? (
              <button
                type="button"
                onClick={() => setExpandedUrl(item.url!)}
                className="group relative block aspect-square w-full bg-black/5"
                aria-label={`View attached image ${item.index + 1}`}
              >
                <img src={item.url} alt={`Support attachment ${item.index + 1}`} className="h-full w-full object-cover" />
                <span className="absolute inset-0 grid place-items-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/35 group-hover:opacity-100">
                  <ZoomIn className="h-6 w-6" />
                </span>
              </button>
            ) : (
              <div className="flex aspect-square flex-col items-center justify-center gap-2 bg-black/5 px-3 text-center text-xs opacity-70">
                {item.failed ? <Image className="h-5 w-5" /> : <Loader2 className="h-5 w-5 animate-spin" />}
                <span>{item.failed ? "Image unavailable" : "Loading image…"}</span>
              </div>
            )}
          </div>
        ))}
      </div>

      {expandedUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/85 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="View support image"
          onClick={() => setExpandedUrl(null)}
        >
          <div className="relative max-h-full max-w-5xl" onClick={(event) => event.stopPropagation()}>
            <img src={expandedUrl} alt="Full-size support attachment" className="max-h-[88vh] max-w-full rounded-xl object-contain" />
            <button
              type="button"
              onClick={() => setExpandedUrl(null)}
              className="absolute -right-2 -top-2 grid h-9 w-9 place-items-center rounded-full bg-black/75 text-white hover:bg-black"
              aria-label="Close image"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
