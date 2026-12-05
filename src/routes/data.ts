import { ApiError } from "../middleware/errors";
import { Router } from "express";
import type { Client42 } from "../services/intra42";

export function createDataRouter({ get42Campuses, get42Student, get42StudentProjects }: Client42) {
  const router = Router();

  router.param("login", (_req, res, next, login: string) => {
    if (!/^[a-zA-Z0-9_-]{1,50}$/.test(login)) {
      res.status(400).json({ error: "Invalid login" });
      return;
    }

    next();
  });

  // Begin routes
  router.get("/", (_req, res) => {
    res.json({
      status: "Okay, running",
      application: "42 Horizon"
    });
  });

  // Test backend
  router.get("/health", (_req, res) => {
    res.json({
      status: "ok",
      application: "42 Horizon"
    });
  });

  router.get("/campuses", async (_req, res) => {
    try {
      const campuses = await get42Campuses();

      res.json({
        total: campuses.length,
        campuses: campuses.map(campus => ({
          id: campus.id,
          name: campus.name,
          city: campus.city ?? null,
          country: campus.country ?? null
        }))
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Failed to retrieve campuses");
    }
  });

  // Get student profile
  router.get("/students/:login", async (req, res) => {
    try {
      const student = await get42Student(req.params.login);

      const mainCursus = student.cursus_users?.find(
        cursus => cursus.cursus_id === 21
      );

      res.json({
        id: student.id,
        login: student.login,
        first_name: student.first_name,
        last_name: student.last_name,
        name: student.displayname,
        image: student.image?.link,
        imageDetails: req.baseUrl.toLowerCase() === "/api/v1" ? student.image : undefined,
        campus: student.campus?.map(campus => ({
          id: campus.id,
          name: campus.name,
          country: campus.country
        })),
        status: mainCursus?.grade ?? null,
        level: mainCursus?.level ?? null,
        skills: mainCursus?.skills ?? [],
        cursus: student.cursus_users?.map(c => ({
          id: c.cursus_id,
          name: c.cursus?.name,
          grade: c.grade,
          level: c.level,
          begin_at: c.begin_at,
          end_at: c.end_at
        }))
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Failed to retrieve student");
    }
  });

  // Get all project attempts
  router.get("/students/:login/projects", async (req, res) => {
    try {
      const student = await get42Student(req.params.login);
      const projects = await get42StudentProjects(student.id);

      res.json({
        student: student.login,
        total: projects.length,
        projects: projects.map(project => ({
          id: project.id,
          project_id: project.project?.id,
          name: project.project?.name,
          slug: project.project?.slug,
          status: project.status,
          score: project.final_mark,
          validated: project["validated?"],
          created_at: project.created_at,
          marked_at: project.marked_at,
          cursus_ids: project.cursus_ids
        }))
      });
    } catch (error) {
      if (error instanceof ApiError) throw error;
      throw new ApiError(502, "Failed to retrieve student projects");
    }
  });

  return router;
}
