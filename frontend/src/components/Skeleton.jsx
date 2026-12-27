// Loading skeletons: grey shapes in the same place and size as the content that is
// coming, so the page doesn't jump when it arrives. One skeleton for each kind of page.
// Screen readers only hear "Loading…".

// One grey shape.
function Bone({ width = '100%', height = 16, round = 8, className = '' }) {
  return <span className={`bone ${className}`} style={{ width, height, borderRadius: round }} />;
}

const times = (count, make) => Array.from({ length: count }, (_, i) => make(i));

function Skeleton({ children }) {
  return (
    <div className="skeleton" role="status">
      <span className="sr-only">Loading…</span>
      <div aria-hidden="true">{children}</div>
    </div>
  );
}

// The venue cards on "Find a pitch": photo, three lines and the "free" badge.
export function VenueCardsSkeleton({ count = 3 }) {
  return (
    <Skeleton>
      {times(count, (i) => (
        <div key={i} className="card venue-card">
          <Bone className="venue-thumb" width="" height="" round={10} /> {/* size: see .venue-thumb */}
          <div className="venue-card-text">
            <Bone width="70%" height={22} />
            <Bone width="90%" height={14} />
            <Bone width="35%" height={14} />
          </div>
          <Bone width={62} height={30} round={999} />
        </div>
      ))}
    </Skeleton>
  );
}

// The whole "Find a pitch" page (while its code is downloading).
export function FindSkeleton() {
  return (
    <>
      <h1>Find a pitch</h1>
      <Skeleton>
        <div className="card filters">
          <Bone height={68} round={10} />
          <Bone height={68} round={10} />
        </div>
      </Skeleton>
      <VenueCardsSkeleton />
    </>
  );
}

// One pitch with its grid of hours.
export function SlotsSkeleton() {
  return (
    <Skeleton>
      <div className="card">
        <Bone width="40%" height={24} />
        <Bone width="30%" height={14} />
        <div className="slots">{times(8, (i) => <Bone key={i} height={60} round={10} />)}</div>
      </div>
    </Skeleton>
  );
}

// A venue: photo, name, address, day picker, pitches.
export function VenueSkeleton() {
  return (
    <>
      <Skeleton>
        <Bone width={90} height={18} />
        <Bone className="venue-cover" height="" round={14} />
        <Bone width="65%" height={34} />
        <Bone width="85%" height={14} />
        <Bone height={40} round={10} className="bone-spaced" />
      </Skeleton>
      <SlotsSkeleton />
    </>
  );
}

// A card with a title, rows of details and buttons (booking summary, one booking).
export function SummarySkeleton() {
  return (
    <Skeleton>
      <div className="card form-card">
        <Bone width="60%" height={34} />
        <div className="summary">
          {times(5, (i) => [<Bone key={`a${i}`} width={52} height={20} />, <Bone key={`b${i}`} width="80%" height={20} />])}
        </div>
        <Bone height={46} round={10} className="bone-spaced" />
        <Bone height={46} round={10} className="bone-spaced" />
      </div>
    </Skeleton>
  );
}

// A form with some fields and a button.
export function FormSkeleton({ fields = 3, wide = false }) {
  return (
    <Skeleton>
      <div className={`card ${wide ? '' : 'form-card'}`}>
        <Bone width="55%" height={34} />
        {times(fields, (i) => (
          <div key={i} className="bone-spaced">
            <Bone width={90} height={14} />
            <Bone height={44} round={10} />
          </div>
        ))}
        <Bone height={46} round={10} className="bone-spaced" />
      </div>
    </Skeleton>
  );
}

// A list of cards with two lines and a status badge (my bookings, my venues).
export function BookingsSkeleton({ title, count = 3 }) {
  return (
    <>
      {title && <h1>{title}</h1>}
      <Skeleton>
        {times(count, (i) => (
          <div key={i} className="card venue-card">
            <div className="venue-card-text">
              <Bone width="55%" height={20} />
              <Bone width="75%" height={14} />
              <Bone width="45%" height={14} />
            </div>
            <Bone width={92} height={26} round={999} />
          </div>
        ))}
      </Skeleton>
    </>
  );
}

// The day of a venue: time, name, status.
export function TimelineSkeleton({ title, count = 4 }) {
  return (
    <>
      {title && <h1>{title}</h1>}
      <Skeleton>
        <div className="card">
          <Bone width="50%" height={24} />
          <Bone width="25%" height={14} />
          <ul className="timeline">
            {times(count, (i) => (
              <li key={i}>
                <Bone width={52} height={22} />
                <div><Bone width="70%" height={16} /><Bone width="45%" height={14} /></div>
                <Bone width={84} height={26} round={999} />
              </li>
            ))}
          </ul>
        </div>
      </Skeleton>
    </>
  );
}

// The answers of the AI helper: a line of text and three slots.
export function SuggestionsSkeleton() {
  return (
    <Skeleton>
      <Bone width="75%" height={14} />
      {times(3, (i) => <Bone key={i} height={62} round={10} className="bone-spaced" />)}
    </Skeleton>
  );
}
