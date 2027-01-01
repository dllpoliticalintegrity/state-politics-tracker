import { ExternalLink } from "lucide-react";

/** Link to the state's own published results. */
export default function ResultsSource({ name, url }: { name: string; url: string }) {
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
    >
      Certified results: {name} <ExternalLink aria-hidden="true" className="h-3 w-3" />
    </a>
  );
}
