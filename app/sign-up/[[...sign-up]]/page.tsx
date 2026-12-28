import { SignUp } from "@clerk/nextjs";
import { isClerkConfigured } from "@/lib/demo-data";

export default function SignUpPage() {
  if (!isClerkConfigured) {
    return (
      <div className="notice">
        Demo mode: add your Clerk keys to <code>.env.local</code> (see README)
        to enable real sign-up.
      </div>
    );
  }
  return (
    <div style={{ display: "grid", placeItems: "center", paddingTop: 32 }}>
      <SignUp />
    </div>
  );
}
