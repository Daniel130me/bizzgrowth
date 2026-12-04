export interface AccountWorkspace {
  id: string;
  name: string;
  type: "service" | "ecommerce";
  country: string | null;
  currency: string;
  role: "OWNER" | "ADMIN" | "MEMBER";
}
