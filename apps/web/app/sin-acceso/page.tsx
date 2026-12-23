import { emailDelPedido } from "@/lib/sesion";

export const dynamic = "force-dynamic";

export default async function SinAcceso() {
  const email = await emailDelPedido();
  return (
    <main>
      <h1>
        Autor<span>IA</span>
      </h1>
      <p>{email ? <>La cuenta <strong>{email}</strong> todavía no tiene acceso a AutorIA.</> : "No se pudo identificar tu cuenta."}</p>
      <p className="vacio">Si te invitaron, avisá a quien te dio acceso para que active tu cuenta.</p>
    </main>
  );
}
