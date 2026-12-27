import type { Metadata } from "next";
import Image from "next/image";
import s from "./home.module.css";

// The front door: AFTERFALL, one tap from playing. No sign-in, no account.
// District Wars stays a link away in the bar and the footer.

const PLAY = "/afterfall/index.html";

export const metadata: Metadata = {
  // the live site, so a shared link's preview image is a full address
  metadataBase: new URL(
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : "https://base-home.vercel.app"
  ),
  title: "AFTERFALL",
  description:
    "The sky has a door. You fell through it. A survival horror story you play in your browser, free, on PC or phone.",
  openGraph: {
    title: "AFTERFALL",
    description:
      "The sky has a door. You fell through it. Free in your browser, on PC or phone.",
    images: [
      {
        url: "/home/og.jpg",
        width: 1200,
        height: 630,
        alt: "A survivor by a campfire at the crash site, at night",
      },
    ],
    type: "website",
  },
  twitter: { card: "summary_large_image", images: ["/home/og.jpg"] },
};

const PLACES = [
  {
    src: "/home/highway.jpg",
    name: "The Evacuation Road",
    line: "Everyone left the same night.",
  },
  { src: "/home/watch.jpg", name: "The Watch", line: "Somebody was watching." },
  {
    src: "/home/lowmere.jpg",
    name: "Lowmere",
    line: "Every clock has stopped.",
  },
  { src: "/home/camp.jpg", name: "The Old Camp", line: "Somebody lived here." },
];

const FEATURES = [
  {
    k: "13",
    t: "places, each with its own music",
    d: "A guitar left at the Old Camp, a radio still playing at Brandt Farm, a clock in Lowmere that nobody winds.",
  },
  {
    k: "500+",
    t: "lines of voiced story",
    d: "Rhea talks you through the dark. The people you meet remember what you did, and some of them lie.",
  },
  {
    k: "1",
    t: "weapon at a time, and it breaks",
    d: "Block, parry, shove and run. Every fight is close, heavy and one mistake from over.",
  },
  {
    k: "∞",
    t: "nights, if you last",
    d: "The Long Night: an endless mode where each night brings an omen that changes the rules.",
  },
];

export default function Home() {
  return (
    <main className={s.page}>
      <header className={s.bar}>
        <span className={s.mark}>AFTERFALL</span>
        <nav className={s.nav}>
          <a href="#story">Story</a>
          <a href="#play">How to play</a>
          <a className={s.dim} href="/game">
            District Wars
          </a>
        </nav>
      </header>

      <section className={s.hero}>
        <div aria-hidden="true" className={s.heroArt}>
          <Image
            alt=""
            className={s.heroImg}
            fill
            priority
            sizes="100vw"
            src="/home/hero.jpg"
          />
          <div className={s.flicker} />
        </div>
        <div aria-hidden="true" className={s.grain} />
        <div className={s.heroText}>
          <p className={s.kicker}>Survival horror · Free in your browser</p>
          <h1 className={s.title}>AFTERFALL</h1>
          <p className={s.tagline}>The sky has a door. You fell through it.</p>
          <div className={s.ctaRow}>
            <a className={s.play} href={PLAY}>
              Play now
            </a>
            <a className={s.ghost} href="#story">
              What happened
            </a>
          </div>
          <p className={s.small}>PC or phone · No download · No sign-in</p>
        </div>
        <a aria-label="Scroll to the story" className={s.scroll} href="#story">
          <span />
        </a>
      </section>

      <section className={s.story} id="story">
        <p className={s.label}>Medevac Two Six · Last contact 03:12</p>
        <h2 className={s.h2}>You wake in the wreck of a medical flight.</h2>
        <div className={s.storyCols}>
          <p>
            The crew is gone. The fuel is leaking. A voice on the radio, Rhea,
            the flight nurse, tells you to find something heavy and get away
            from the fire before it gets bigger.
          </p>
          <p>
            Past the trees there is a road everyone fled down on the same night,
            a village where every clock stopped, and something old in the stones
            that has been counting. Keep the fire lit. Keep moving. Find out why
            you were on that plane.
          </p>
        </div>
      </section>

      <section aria-label="Places in the game" className={s.gallery}>
        {PLACES.map((p) => (
          <figure className={s.shot} key={p.name}>
            <Image
              alt={`${p.name}, in the game`}
              height={720}
              sizes="(max-width: 760px) 100vw, 50vw"
              src={p.src}
              width={1280}
            />
            <figcaption>
              <strong>{p.name}</strong>
              <span>{p.line}</span>
            </figcaption>
          </figure>
        ))}
      </section>

      <section className={s.features}>
        {FEATURES.map((f) => (
          <div className={s.feature} key={f.t}>
            <div className={s.big}>{f.k}</div>
            <h3>{f.t}</h3>
            <p>{f.d}</p>
          </div>
        ))}
      </section>

      <section className={s.howto} id="play">
        <h2 className={s.h2}>How to play</h2>
        <div className={s.howCols}>
          <div>
            <h3>On a computer</h3>
            <p>
              WASD to move, mouse to look, click to strike, right-click to
              block. A gamepad works too.
            </p>
          </div>
          <div>
            <h3>On a phone</h3>
            <p>
              Turn it sideways. Left thumb moves, right thumb looks; the buttons
              fight. Graphics drop to fit.
            </p>
          </div>
          <div>
            <h3>Your progress</h3>
            <p>
              Saved in your browser, on this device. Free to play, start to
              finish. Nothing to buy to finish it.
            </p>
          </div>
        </div>
      </section>

      <section className={s.final}>
        <p className={s.tagline}>Keep the fire lit.</p>
        <a className={s.play} href={PLAY}>
          Play AFTERFALL
        </a>
      </section>

      <footer className={s.foot}>
        <span>AFTERFALL · a Base Home game</span>
        <a href="/game">Play District Wars</a>
        <span className={s.fine}>
          Wallet and shop are optional testnet features. No real funds. Not
          affiliated with Robinhood.
        </span>
      </footer>
    </main>
  );
}
