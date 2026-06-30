import { useEffect, useState } from "react";
import { createBrowserRouter, RouterProvider } from "react-router";
import { ErrorBoundary } from "react-error-boundary";
import { useColorMode } from "@chakra-ui/react";

import About from "./pages/about/About";
import AdminFaculty from "./pages/admin/faculty/Faculty";
import AdminFacultyCertificates from "./pages/admin/faculty/certificates/Certificates";
import AdminFacultyImport from "./pages/admin/faculty/import/FacultyImport";
import AdminFeedback from "./pages/admin/feedback/Feedback";
import AdminHome from "./pages/admin/home/Home";
import AdminLogs from "./pages/admin/logs/Logs";
import AdminSettings from "./pages/admin/settings/Settings";
import AdminStudents from "./pages/admin/student/Students";
import AdminStudentCertificates from "./pages/admin/student/certificates/Certificates";
import AdminStudentsImport from "./pages/admin/student/import/StudentImport";
import Auth from "./pages/auth/Auth";
import Certificate from "./pages/certificate/Certificate";
import ErrorPage from "./components/Error";
import Events from "./pages/events/Events";
import Event from "./pages/events/event/Event";
import FacultyCertificates from "./pages/faculty/certificates/Certificates";
import FacultyCertifications from "./pages/faculty/certifications/Certificates";
import FacultyHome from "./pages/faculty/home/Home";
import FacultySettings from "./pages/faculty/settings/Settings";
import FacultyStudent from "./pages/faculty/student/Students";
import FacultyStudentAdd from "./pages/faculty/student/import/StudentImport";
import Feedback from "./pages/feedback/Feedback";
import FourZeroFour from "./pages/four-zero-four/FourZeroFour";
import House from "./pages/houses/house/House";
import Houses from "./pages/houses/Houses";
import Lander from "./pages/lander/Lander";
import Maintainance from "./pages/maintainance-mode/Maintainance";
import StudentCertificates from "./pages/student/certificates/Certificates";
import StudentHome from "./pages/student/home/Home";
import StudentProfile from "./pages/profile/Profile";
import StudentSettings from "./pages/student/settings/Settings";
import AdminLayout from "./components/layouts/AdminLayout";
import FacultyLayout from "./components/layouts/FacultyLayout";
import SelectiveLayout from "./components/layouts/SelectiveLayout";
import StudentLayout from "./components/layouts/StudentLayout";
import Enrollments from "./pages/faculty/enrollments/Enrollments";
import useAxios from "./config/axios";

const getRouterBasename = () => {
  const raw = import.meta.env.VITE_BASENAME || "/";
  if (raw === "/") return "/";
  return `/${raw.replace(/^\/+|\/+$/g, "")}`;
};

function withBoundary(element: JSX.Element) {
  return <ErrorBoundary FallbackComponent={ErrorPage}>{element}</ErrorBoundary>;
}

function App() {
  const studentRoutes = [
    { path: "", element: <StudentHome /> },
    { path: "certificates", element: <StudentCertificates /> },
    { path: "settings", element: <StudentSettings /> },
  ];

  const adminRoutes = [
    { path: "", element: <AdminHome /> },
    { path: "students", element: <AdminStudents /> },
    { path: "students/add", element: <AdminStudentsImport /> },
    { path: "faculty/add", element: <AdminFacultyImport /> },
    { path: "faculty", element: <AdminFaculty /> },
    { path: "settings", element: <AdminSettings /> },
    { path: "logs", element: <AdminLogs /> },
    { path: "certificates", element: <AdminStudentCertificates /> },
    { path: "feedback", element: <AdminFeedback /> },
    { path: "faculty/certificates", element: <AdminFacultyCertificates /> },
  ];

  const facultyRoutes = [
    { path: "", element: <FacultyHome /> },
    { path: "certificates", element: <FacultyCertificates /> },
    { path: "enrollments", element: <Enrollments /> },
    { path: "settings", element: <FacultySettings /> },
    { path: "students", element: <FacultyStudent /> },
    { path: "students/add", element: <FacultyStudentAdd /> },
    { path: "certifications", element: <FacultyCertifications /> },
  ];

  const selectiveRoutes = [
    { path: "/certificates/:id", element: <Certificate /> },
    { path: "/events", element: <Events /> },
    { path: "/events/:id", element: <Event /> },
    { path: "/profile/:id", element: <StudentProfile /> },
    { path: "/houses", element: <Houses /> },
    { path: "/houses/:id", element: <House /> },
  ];

  const router = createBrowserRouter(
    [
      { path: "/feedback", element: withBoundary(<Feedback />) },
      { path: "/auth", element: withBoundary(<Auth />) },
      { path: "/", element: withBoundary(<Lander />) },
      {
        path: "/",
        element: withBoundary(<SelectiveLayout />),
        children: selectiveRoutes,
      },
      {
        path: "/student",
        element: withBoundary(<StudentLayout />),
        children: studentRoutes,
      },
      {
        path: "/admin",
        element: withBoundary(<AdminLayout />),
        children: adminRoutes,
      },
      {
        path: "/faculty",
        element: withBoundary(<FacultyLayout />),
        children: facultyRoutes,
      },
      { path: "/about", element: withBoundary(<About />) },
      { path: "*", element: withBoundary(<FourZeroFour />) },
    ],
    { basename: getRouterBasename() }
  );

  const maintainanceModeRouter = createBrowserRouter(
    [
      { path: "*", element: <Maintainance /> },
      { path: "/auth", element: <Auth /> },
      { path: "/admin", element: <AdminLayout />, children: adminRoutes },
      { path: "/about", element: <About /> },
    ],
    { basename: getRouterBasename() }
  );

  const [maintainenaceMode, setMaintainenaceMode] = useState(false);

  useEffect(() => {
    const axios = useAxios();

    axios.get("/maintainance").catch((err) => {
      if (err.response?.status === 503) {
        setMaintainenaceMode(true);
        return;
      }
      console.error(err);
    });
  }, []);

  const { colorMode } = useColorMode();
  useEffect(() => {
    const htmlElement = document.documentElement;
    if (colorMode === "dark") {
      htmlElement.classList.add("dark");
    } else {
      htmlElement.classList.remove("dark");
    }
  }, [colorMode]);

  return (
    <ErrorBoundary FallbackComponent={ErrorPage}>
      <RouterProvider router={maintainenaceMode ? maintainanceModeRouter : router} />
    </ErrorBoundary>
  );
}

export default App;
