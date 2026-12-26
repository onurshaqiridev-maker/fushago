// A venue photo that never makes the page jump: the space is reserved with CSS
// (.venue-thumb, .venue-cover …). Without a photo we show a small drawn pitch.
//
// `eager` = visible right away, so load it first. All other photos are lazy:
// the browser downloads them only when the user scrolls near them.
export default function VenuePhoto({ url, alt = '', className, eager = false }) {
  if (!url) return <span className={`${className} photo-empty`} aria-hidden="true" />;
  return (
    <img className={className} src={url} alt={alt} width="800" height="500" decoding="async"
      loading={eager ? 'eager' : 'lazy'} fetchPriority={eager ? 'high' : 'auto'} />
  );
}
