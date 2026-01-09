import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/auth.context";

export default function ProtectedRoute({ children }) {
  const { token } = useAuth();
  return token ? children : <Navigate to="/login" />;
}
