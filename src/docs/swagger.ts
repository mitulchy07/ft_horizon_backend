
import swaggerUi from "swagger-ui-express";
import type { Express } from "express";

function legalOperation(summary: string) {
  return {
    tags: ["Legal"],
    summary,
    parameters: [{ name: "lang", in: "query", schema: { type: "string", enum: ["fr", "en", "ar"], default: "fr" } }],
    responses: {
      200: {
        description: "Approved legal document",
        content: { "application/json": {
          schema: { type: "object", required: ["paragraphs"], properties: {
            paragraphs: { type: "array", items: { type: "string" } }
          } }
        } }
      },
      400: { description: "Invalid language" },
      503: { description: "Approved content is unavailable" }
    }
  };
}

export function setupSwagger(app: Express) {
  const loginParam = {
    name: "login",
    in: "path",
    required: true,
    schema: { type: "string", example: "hchowdhu" }
  };

  const spec = {
    openapi: "3.0.3",

    info: {
      title: "42 Horizon API",
      version: "1.0.0",
      description: "Versioned API. Existing unversioned endpoints remain available during migration."
    },

    servers: [{ url: "/", description: "Current host" }],

    tags: [
      { name: "System" },
      { name: "Campuses" },
      { name: "Students" },
      { name: "Authentication" },
      { name: "Legal" }
    ],

    paths: {
      "/api/v1/legal/privacy-policy": { get: legalOperation("Get the privacy policy") },
      "/api/v1/legal/terms-of-service": { get: legalOperation("Get the terms of service") },
      "/api": {
        get: {
          tags: ["System"],
          summary: "API status",
          responses: {
            200: { description: "Backend running" }
          }
        }
      },

      "/api/v1/health": {
        get: {
          tags: ["System"],
          summary: "Health check",
          responses: {
            200: { description: "Backend healthy" }
          }
        }
      },

      "/api/v1/campuses": {
        get: {
          tags: ["Campuses"],
          summary: "List 42 campuses",
          responses: {
            200: {
              description: "Campuses retrieved",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["total", "campuses"],
                    properties: {
                      total: { type: "integer", minimum: 0 },
                      campuses: {
                        type: "array",
                        items: {
                          type: "object",
                          required: ["id", "name", "city", "country"],
                          properties: {
                            id: { type: "integer" },
                            name: { type: "string" },
                            city: { type: "string", nullable: true },
                            country: { type: "string", nullable: true }
                          }
                        }
                      }
                    }
                  }
                }
              }
            },
            502: { description: "42 API error" },
            503: { description: "Upstream quota, temporary provider error, or shared storage unavailable. Retry-After is supplied for quota or provider cooldowns." },
            504: { description: "42 API request timed out" }
          }
        }
      },

      "/api/v1/students/{login}": {
        get: {
          tags: ["Students"],
          summary: "Get student profile",
          parameters: [loginParam],
          responses: {
            200: {
              description: "Student profile retrieved",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    properties: {
                      image: {
                        type: "string", format: "uri", nullable: true,
                        description: "Original 42 photo URL retained for compatibility"
                      },
                      imageDetails: {
                        type: "object", nullable: true,
                        description: "Original image object from 42 when supplied",
                        properties: {
                          link: { type: "string", format: "uri", nullable: true },
                          versions: {
                            type: "object", nullable: true,
                            description: "Native 42 image URLs by size, such as micro, small, medium and large",
                            additionalProperties: { type: "string", format: "uri", nullable: true }
                          }
                        }
                      }
                    }
                  }
                }
              }
            },
            400: { description: "Invalid login" },
            404: { description: "Student not found" },
            502: { description: "42 API error" },
            503: { description: "Upstream quota, temporary provider error, or shared storage unavailable. Retry-After is supplied for quota or provider cooldowns." },
            504: { description: "42 API request timed out" }
          }
        }
      },

      "/api/v1/students/{login}/avatar": {
        get: {
          tags: ["Students"],
          summary: "Get your own 42 avatar",
          description: "Requires a Horizon session belonging to the requested student. The server may use another native 42 size when the requested size has no URL.",
          parameters: [loginParam, {
            name: "size", in: "query",
            schema: { type: "string", enum: ["large", "medium", "small", "micro"], default: "medium" }
          }],
          responses: {
            200: {
              description: "Private, non-cacheable JPEG image",
              content: { "image/jpeg": { schema: { type: "string", format: "binary" } } }
            },
            400: { description: "Invalid login or size" },
            401: { description: "Horizon session required" },
            403: { description: "The session does not belong to this student" },
            404: { description: "Avatar not found" },
            429: { description: "Avatar request limit reached" },
            502: { description: "42 avatar unavailable or invalid" },
            503: { description: "42 service or shared session storage unavailable" },
            504: { description: "42 request timed out" }
          }
        }
      },

      "/api/v1/students/{login}/projects": {
        get: {
          tags: ["Students"],
          summary: "Get student project history",
          parameters: [loginParam],
          responses: {
            200: { description: "Student projects retrieved" },
            400: { description: "Invalid login" },
            404: { description: "Student not found" },
            502: { description: "42 API error" },
            503: { description: "Upstream quota, temporary provider error, or shared storage unavailable. Retry-After is supplied for quota or provider cooldowns." },
            504: { description: "42 API request timed out" }
          }
        }
      },

      "/api/v1/auth/42": {
        get: {
          tags: ["Authentication"],
          summary: "Login with 42",
          description:
            "### [Click here to Login with 42](/api/v1/auth/42)\n\n" +
            "After authentication, return to Swagger and " +
            "execute **GET /api/v1/auth/me** to verify your session.\n\n" +
            "For a Render session, open Swagger on Render before signing in.\n\n" +
            "Use the link instead of Try it out because OAuth " +
            "requires browser navigation.",
          responses: {
            302: { description: "Redirect to 42 Intranet" },
            429: { description: "Too many pending local sign-ins" },
            500: { description: "OAuth configuration error" },
            503: { description: "Shared session or OAuth state storage unavailable" }
          }
        }
      },

      "/api/v1/auth/42/callback": {
        get: {
          tags: ["Authentication"],
          summary: "42 OAuth callback",
          description:
            "Automatically called by 42 after authentication. " +
            "State is session-bound, expires after five minutes, and is consumed once. " +
            "Do not execute manually.",
          parameters: [
            {
              name: "code",
              in: "query",
              required: true,
              schema: { type: "string" }
            },
            {
              name: "state",
              in: "query",
              required: true,
              schema: { type: "string" }
            }
          ],
          responses: {
            302: { description: "Authentication successful" },
            400: { description: "Invalid OAuth callback or authorization denied" },
            500: { description: "OAuth configuration or session error" },
            502: { description: "42 API error" },
            503: { description: "Upstream quota, temporary provider error, or shared storage unavailable. Retry-After is supplied for quota or provider cooldowns." },
            504: { description: "42 API request timed out" }
          }
        }
      },

      "/api/v1/auth/me": {
        get: {
          tags: ["Authentication"],
          summary: "Get authenticated user",
          description:
            "Returns the currently logged-in 42 student. " +
            "Requires an active browser session.",
          responses: {
            200: {
              description: "Authenticated user",
              content: {
                "application/json": {
                  example: {
                    id: 12345,
                    login: "student42",
                    name: "Example Student"
                  }
                }
              }
            },
            401: { description: "Not authenticated" },
            503: { description: "Shared session storage unavailable" }
          }
        }
      },

      "/api/v1/auth/logout": {
        post: {
          tags: ["Authentication"],
          summary: "Logout from 42 Horizon",
          description:
            "Destroys the current session. " +
            "After logout, GET /api/v1/auth/me should return 401.",
          responses: {
            200: {
              description: "Logout successful",
              content: {
                "application/json": {
                  example: {
                    message: "Successfully logged out"
                  }
                }
              }
            },
            403: { description: "Origin is not allowed" },
            500: { description: "Session error" },
            503: { description: "Shared session storage unavailable" }
          }
        }
      }
    }
  };

  app.use(
    "/api/docs",
    swaggerUi.serve,
    swaggerUi.setup(spec, {
      swaggerOptions: {
        withCredentials: true,
        docExpansion: "list",
        displayRequestDuration: true
      }
    })
  );
}
