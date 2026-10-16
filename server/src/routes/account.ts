import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { AuthStore } from "../auth/store.js";

// Minimal in-browser deletion form. It signs in with email + password to get
// an access token, asks for confirmation, then calls DELETE /v1/account.
// Escape note: this page is fully static (no server interpolation), so there
// is no injection surface here.
const DELETE_PAGE_HTML = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Delete account</title>
<style>
body { font-family: system-ui, sans-serif; max-width: 28rem; margin: 3rem auto; padding: 0 1rem; }
label { display: block; margin: 0.75rem 0 0.25rem; }
input { width: 100%; padding: 0.5rem; box-sizing: border-box; }
button { margin-top: 1rem; padding: 0.6rem 1rem; }
#status { margin-top: 1rem; white-space: pre-wrap; }
</style>
</head>
<body>
<h1>Delete account</h1>
<p>This permanently removes your account and all synced data from this server. This cannot be undone.</p>
<form id="delete-form">
<label for="email">Email</label>
<input id="email" name="email" type="email" required autocomplete="username" />
<label for="password">Password</label>
<input id="password" name="password" type="password" required autocomplete="current-password" />
<button type="submit">Delete my account</button>
</form>
<p id="status" role="status"></p>
<script>
(function () {
  var form = document.getElementById("delete-form");
  var status = document.getElementById("status");
  form.addEventListener("submit", function (ev) {
    ev.preventDefault();
    status.textContent = "";
    var email = document.getElementById("email").value;
    var password = document.getElementById("password").value;
    if (!window.confirm("Permanently delete this account and all synced data?")) {
      return;
    }
    fetch("/v1/auth/login", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: email, password: password }),
    })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("Sign-in failed (status " + res.status + ").");
        }
        return res.json();
      })
      .then(function (data) {
        return fetch("/v1/account", {
          method: "DELETE",
          headers: { authorization: "Bearer " + data.accessToken },
        });
      })
      .then(function (res) {
        if (!res.ok) {
          throw new Error("Deletion failed (status " + res.status + ").");
        }
        return res.json();
      })
      .then(function () {
        status.textContent = "Account deleted.";
        form.reset();
      })
      .catch(function (err) {
        status.textContent = "Error: " + err.message;
      });
  });
})();
</script>
</body>
</html>
`;

export function accountRoutes(store: AuthStore) {
  return async function (app: FastifyInstance): Promise<void> {
    app.delete(
      "/v1/account",
      { preHandler: [app.authenticate] },
      async (request: FastifyRequest, reply: FastifyReply) => {
        const userId = request.authUserId;
        if (userId === undefined) {
          await reply.code(401).send({
            error: {
              code: "UNAUTHORIZED",
              message: "Missing, expired, or invalid access token",
            },
          });
          return;
        }
        const purged = await store.purgeUser(userId);
        if (!purged) {
          await reply.code(401).send({
            error: {
              code: "UNAUTHORIZED",
              message: "Missing, expired, or invalid access token",
            },
          });
          return;
        }
        await reply
          .code(200)
          .send({ ok: true, purgedAt: new Date().toISOString() });
      },
    );

    app.get(
      "/delete-account",
      async (_request: FastifyRequest, reply: FastifyReply) => {
        await reply.type("text/html").code(200).send(DELETE_PAGE_HTML);
      },
    );
  };
}
