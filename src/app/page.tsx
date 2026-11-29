import { redirect } from "next/navigation";

// A home do sistema é o chat (D56). A lista de clientes e o cadastro de cliente novo ficam em /clientes.
export default function Inicio() {
  redirect("/chat");
}
