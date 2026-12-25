import PayExperience from "../../components/PayExperience";

// Legacy self-contained links: /p#<encoded payload>. Kept working forever;
// new links are short: /p/<id>#k=<key>.
export default function PayPage() {
  return <PayExperience />;
}
