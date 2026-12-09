import Link from "next/link";

export default function NotFound() {
  return (
    <div className="center-page" style={{ minHeight: "100vh" }}><div className="box">
      <Link className="logo" href="/"><i />Spaces</Link>
      <h1 style={{ marginTop: 24 }}>Page not <em>found</em></h1>
      <p>The link may be broken, or the page may need you to be signed in with a different account.</p>
      <div className="row"><Link className="btn btn-primary" href="/space">Open your space</Link><Link className="btn btn-secondary" href="/">Home</Link></div>
    </div></div>
  );
}
