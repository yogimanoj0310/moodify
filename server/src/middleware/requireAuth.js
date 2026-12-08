import jwt from "jsonwebtoken";

export function requireAuth(jwtSecret) {
  return (req, res, next) => {
    const authorization = req.get("authorization");
    if (!authorization || !authorization.startsWith("Bearer ")) {
      return res.status(401).json({ error: "Authentication required" });
    }

    try {
      const payload = jwt.verify(authorization.slice(7), jwtSecret);
      if (
        typeof payload !== "object" ||
        typeof payload.sub !== "string" ||
        !/^[1-9]\d*$/.test(payload.sub) ||
        !Number.isSafeInteger(Number(payload.sub))
      ) {
        return res.status(401).json({ error: "Invalid or expired token" });
      }
      req.user = { id: Number(payload.sub) };
      return next();
    } catch {
      return res.status(401).json({ error: "Invalid or expired token" });
    }
  };
}
