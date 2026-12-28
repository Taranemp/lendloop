import PublicTools from "@/components/PublicTools";
import AuthControls from "@/components/AuthControls";

// Public landing page: company name, tagline, read-only tool list
// (name + category only), and the Clerk sign-in call to action.
export default function HomePage() {
  return (
    <>
      <section className="hero">
        <h1>LendLoop</h1>
        <p className="tagline">Borrow what you need. Lend what you don&apos;t.</p>
        <AuthControls />
      </section>
      <section className="block">
        <h2>Tools in your neighborhood</h2>
        <PublicTools />
      </section>
    </>
  );
}
