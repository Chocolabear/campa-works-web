import './App.css';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'; 
import Login from './pages/Login/Login';
import Register from './pages/admin/Register/Register';
import Dashboard from './pages/admin/Dashboard/Dashboard';
import Layout from './component/Layout/Layout';
import DashboardDetail from './pages/admin/DashboardDetail/DashboardDetail';
import MasterCourse from './pages/admin/Master_Course/Master_Course';
import Lectureroom from './pages/admin/Lectureroom/Lectureroom';
import Curriculum from './pages/admin/Curriculum/Curriculum';
import Assignment from './pages/admin/Assignment/Assignment';
import Facility from './pages/admin/Facility/Facility';
import Professor from './pages/admin/Professor/Professor';
import Setting from './pages/professor/Setting/Setting';
import CoursePreference from './pages/professor/CoursePreference/CoursePreference';
import ProfessorDashboard from './pages/professor/Dashboard/Dashboard';
import ProfessorAssignment from './pages/professor/Assignment/Assignment';
import ProfessorSchedule from './pages/professor/Schedule/Schedule';
import TimetablePre from './pages/admin/Timetable/TimetablePre';
import Timetable from './pages/admin/Timetable/Timetable';
import Semester from './pages/admin/Semester/Semester';
import Major from './pages/admin/Major/Major';
//import Header from './component/Header/Header';
//import Sidebar from './component/Sidebar/sidebar';



function App() {
  const userRole = sessionStorage.getItem('userRole') || 'PROFESSOR';
  return (
    <BrowserRouter>
      <Routes>
          <Route path="/" element={<Navigate to="/login" />} />
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />}/>

          <Route element={<Layout userRole={userRole} />}>
            <Route path="/dashboard" element={<Dashboard/>}/>
            <Route path="/dashboard/:professorId" element={<DashboardDetail/>}/>
            <Route path="/mastercourse" element={<MasterCourse/>}/>
            <Route path="/lectureroom" element={<Lectureroom/>}/>
            <Route path="/curriculum" element={<Curriculum/>}/>
            <Route path="/assignments" element={<Assignment/>}/>
            <Route path="/facility" element={<Facility/>}/>
            <Route path="/schedules" element={<TimetablePre />} />
            <Route path="/timetable/:building/:floor/:room" element={<Timetable />} />
            <Route path="/professor" element={<Professor/>}/>
            <Route path="/semesters" element={<Semester/>}/>
            <Route path="/majors" element={<Major/>}/>

            <Route path="/professor/dashboard" element={<ProfessorDashboard/>}/>
            <Route path="/professor/setting" element={<Setting/>}/>
            <Route path="/professor/preferences" element={<CoursePreference />} />
            <Route path="/professor/assignments" element={<ProfessorAssignment/>}/>
            <Route path="/professor/schedules" element={<ProfessorSchedule/>}/>
            {/* <Route path="/Header" element={<Header/>}/> */}
            {/*<Route path="/sidebar" element={<Sidebar/>}/>*/}
          </Route>
      </Routes>
    </BrowserRouter>
  );
}

export default App;
