import PayExperience from "../../../components/PayExperience";

// Short links: /p/<id>#k=<key>. The id fetches the encrypted payload from
// /api/links/<id>; the key in the fragment decrypts it in this browser.
export default async function ShortPayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PayExperience shortId={id} />;
}
