import { useState, useEffect } from 'react';
import './Assignment.css';
import axios from 'axios';
import * as XLSX from 'xlsx';
import searchIcon from '../../../assets/icons/sear.png';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';
const POSITION_LABEL = {
    PROFESSOR: '전임 교수', INVITED: '초빙 교수', CONCURRENT: '겸임 교수',
    VISITING: '방문 교수', EMERITUS: '명예 교수',
};
const masterOf = (course) => course?.course_curriculum?.master_course_id;
const professorName = (p) => p?.user?.username || '-';
const positionText = (p) => POSITION_LABEL[p?.position] || p?.position || '-';
const CATEGORY_LABEL = {
    MAJOR_REQUIRED: '전공', MAJOR_ELECTIVE: '전공', GENERAL_ELECTIVE: '교양',
    TEACHER_EDUCATION: '교직', FREE_ELECTIVE: '일반선택',
};
const courseText = (course) => `${masterOf(course)?.course_name || '-'} (${course?.section_number}분반)`;


export default function Assignment() {
    const [searchTerm, setSearchTerm] = useState('');
    const [courses, setCourses] = useState([]);
    const [assignments, setAssignments] = useState([]);
    const [preferences, setPreferences] = useState([]);
    const [quotas, setQuotas] = useState([]);
    const [professors, setProfessors] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeSemesters, setActiveSemesters] = useState([]);
    const [selectedSemesterId, setSelectedSemesterId] = useState(null);
    const [onlyUnassigned, setOnlyUnassigned] = useState(false);
    const [selectedProfessorId, setSelectedProfessorId] = useState(null);
    const [manualCourseId, setManualCourseId] = useState('');
    const [saving, setSaving] = useState(false);
      const [autoAssigning, setAutoAssigning] = useState(false);
    const [exporting, setExporting] = useState(false);

    useEffect(() => {
        const fetchAll = async () => {
            try {
                const [courseRes, assignRes, prefRes, quotaRes, profRes, semesterRes] = await Promise.all([
                    axios.get('/api/courses'),
                    axios.get('/api/course-assignments'),
                    axios.get('/api/course-preferences'),
                    axios.get('/api/professor-quotas'),
                    axios.get('/api/professors'),
                    axios.get('/api/semesters', { params: { semester_status: 'ACTIVE' } }),
                ]);
                setCourses(courseRes.data);
                setAssignments(assignRes.data);
                setPreferences(prefRes.data);
                setQuotas(quotaRes.data);
                setProfessors(profRes.data);
                const active = sortSemestersNewestFirst(semesterRes.data.filter((semester) => semester.semester_status === 'ACTIVE'));
                setActiveSemesters(active);
                setSelectedSemesterId(latestActiveSemester(active)?.id ?? null);
            } catch (error) {
                console.error('Error fetching assignments:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchAll();
    }, []);

    const tab = activeSemesters.find((semester) => semester.id === selectedSemesterId) || latestActiveSemester(activeSemesters);
    const inTab = (course) => {
        const curriculum = course?.course_curriculum?.curriculum;
        return curriculum?.semester?.year + curriculum?.grade - 1 === tab?.year && curriculum?.semester?.semester_ === tab?.semester_;
    };

    const indexTab = (courseList, assignmentList, quotaList, professorList) => {
        const tabAssignments = assignmentList.filter((a) => inTab(a.course));
        const assignmentsByProfessor = {};
        const assignedProfessorsByCourse = {};
        tabAssignments.forEach((a) => {
            (assignmentsByProfessor[a.professor.id] ||= []).push(a);
            (assignedProfessorsByCourse[a.course.id] ||= []).push(a.professor);
        });
        const quotaByProfessor = {};
        quotaList
            .filter((q) => q.semester?.year === tab?.year && q.semester?.semester_ === tab?.semester_)
            .forEach((q) => { quotaByProfessor[q.professor.id] = q; });
        return {
            tabCourses: courseList.filter(inTab),
            tabAssignments,
            assignmentsByProfessor,
            assignedProfessorsByCourse,
            quotaByProfessor,
            activeProfessors: professorList.filter((p) => p.professor_status === 'ACTIVE'),
        };
    };

    const {
        tabCourses, tabAssignments, assignmentsByProfessor, assignedProfessorsByCourse, quotaByProfessor, activeProfessors,
    } = indexTab(courses, assignments, quotas, professors);
    const tabPreferences = preferences.filter((p) => inTab(p.course));

    const preferencesByProfessor = {};
    tabPreferences.forEach((p) => {
        (preferencesByProfessor[p.professor.id] ||= []).push(p);
    });
    const loadOf = (professorId) => {
        const list = assignmentsByProfessor[professorId] || [];
        const credit = list.reduce((sum, a) => sum + (masterOf(a.course)?.credit ?? 0), 0);
        const hour = list.reduce((sum, a) => sum + (masterOf(a.course)?.lecture ?? 0) + (masterOf(a.course)?.practice ?? 0), 0);
        const quota = quotaByProfessor[professorId];
        const used = quota?.quota_type === 'HOUR' ? hour : credit;
        const unit = quota?.quota_type === 'HOUR' ? '시간' : '학점';
        if (!quota) return { text: `${used}/`, over: false };
        if (quota.quota_value === 0) return { text: used > 0 ? `안식년 (${used}${unit} 배정)` : '안식년', over: used > 0 };
        return {
            text: `${used}/${quota.quota_value}${unit}`,
            over: used > quota.quota_value,
        };
    };

    const assignedCourseCount = tabCourses.filter((c) => assignedProfessorsByCourse[c.id]?.length).length;
    const term = searchTerm.toLowerCase();
    const filteredProfessors = activeProfessors
        .filter((p) => !onlyUnassigned || !assignmentsByProfessor[p.id]?.length)
        .filter((p) =>
            professorName(p).toLowerCase().includes(term) ||
            positionText(p).includes(searchTerm) ||
            (assignmentsByProfessor[p.id] || []).some((a) => masterOf(a.course)?.course_name?.toLowerCase().includes(term)))
        .sort((a, b) => professorName(a).localeCompare(professorName(b), 'ko'));

    const selectedProfessor = professors.find((p) => p.id === selectedProfessorId);
    const selectedAssignments = selectedProfessor ? assignmentsByProfessor[selectedProfessor.id] || [] : [];
    const selectedCourseIds = new Set(selectedAssignments.map((a) => a.course.id));
    const selectedPreferences = selectedProfessor
        ? [...(preferencesByProfessor[selectedProfessor.id] || [])].sort((a, b) => a.priority - b.priority)
        : [];
    const selectableCourses = tabCourses
        .filter((c) => !selectedCourseIds.has(c.id))
        .sort((a, b) =>
            (masterOf(a)?.course_name || '').localeCompare(masterOf(b)?.course_name || '', 'ko') ||
            a.section_number - b.section_number);
    const selectedLoad = selectedProfessor ? loadOf(selectedProfessor.id) : null;

    const otherProfessorsText = (courseId) => {
        const others = (assignedProfessorsByCourse[courseId] || []).filter((p) => p.id !== selectedProfessorId);
        return others.length ? `담당: ${others.map(professorName).join(', ')}` : '미배정';
    };

    const openPanel = (professorId) => {
        setSelectedProfessorId(professorId);
        setManualCourseId('');
    };

    const closePanel = () => {
        setSelectedProfessorId(null);
        setManualCourseId('');
    };

    const refreshAssignments = async () => {
        setAssignments((await axios.get('/api/course-assignments')).data);
    };

    const offeredAssignmentCount = tabAssignments.length;

    const courseSheet = (data, semesterText, majorOf) => {
        const { tabCourses, assignedProfessorsByCourse } = data;
        const groups = {};
        tabCourses.forEach((course) => {
            const group = masterOf(course)?.course_type === 'GRADUATE' ? '대학원' : majorOf(course) || '기타';
            const ccId = course.course_curriculum?.id;
            ((groups[group] ||= {})[ccId] ||= []).push(course);
        });
        const maxSections = Math.max(1, ...Object.values(groups).flatMap((byCc) => Object.values(byCc).map((list) => list.length)));
        const header = [
            '학년', '과목코드', '과목명', '강의언어', '필수', '합반', '설계.실습', '분반수', '학점', '정원', '과목구분',
            ...Array.from({ length: maxSections }, (_, index) => `담당교수 ${index + 1}`),
        ];

        const aoa = [];
        const merges = [];
        Object.keys(groups)
            .sort((a, b) => (a === '대학원') - (b === '대학원') || a.localeCompare(b, 'ko'))
            .forEach((group) => {
                merges.push({ s: { r: aoa.length, c: 0 }, e: { r: aoa.length, c: header.length - 1 } });
                aoa.push([`${group} 교과목개설(${tab.year}년 ${SEMESTER_LABELS[tab.semester_] || tab.semester_})`]);
                aoa.push(header);
                Object.values(groups[group])
                    .map((list) => [...list].sort((a, b) => a.section_number - b.section_number))
                    .sort((a, b) =>
                        (a[0].course_curriculum?.curriculum?.grade ?? 0) - (b[0].course_curriculum?.curriculum?.grade ?? 0) ||
                        (masterOf(a[0])?.course_name || '').localeCompare(masterOf(b[0])?.course_name || '', 'ko'))
                    .forEach((list) => {
                        const first = list[0];
                        const master = masterOf(first);
                        const category = first.course_curriculum?.course_category;
                        const professorsText = list.map((course) => {
                            const names = (assignedProfessorsByCourse[course.id] || []).map(professorName).join(', ');
                            return names && course.language === 'ENGLISH' ? `${names}(영어)` : names;
                        });
                        aoa.push([
                            first.course_curriculum?.curriculum?.grade ?? '',
                            master?.course_code || '',
                            master?.course_name || '',
                            list.some((course) => course.language === 'ENGLISH') ? '영어' : '',
                            category === 'MAJOR_REQUIRED' ? '필수' : '',
                            '',
                            '',
                            list.length,
                            `${master?.credit ?? 0}-${master?.lecture ?? 0}-${master?.practice ?? 0}`,
                            first.capacity ?? '',
                            CATEGORY_LABEL[category] || category || '',
                            ...professorsText,
                        ]);
                    });
                aoa.push([]);
            });

        const worksheet = XLSX.utils.aoa_to_sheet(aoa);
        worksheet['!merges'] = merges;
        worksheet['!cols'] = header.map((_, index) => ({ wch: index === 2 ? 28 : index > 10 ? 16 : 9 }));
        return worksheet;
    };

    const exportExcel = async () => {
        setExporting(true);
        let data;
        try {
            const [courseRes, assignRes, quotaRes, profRes] = await Promise.all([
                axios.get('/api/courses'),
                axios.get('/api/course-assignments'),
                axios.get('/api/professor-quotas'),
                axios.get('/api/professors'),
            ]);
            setCourses(courseRes.data);
            setAssignments(assignRes.data);
            setQuotas(quotaRes.data);
            setProfessors(profRes.data);
            data = indexTab(courseRes.data, assignRes.data, quotaRes.data, profRes.data);
        } catch (error) {
            alert('엑셀 내보내기 실패\n' + (error.response?.data?.message || error.message));
            return;
        } finally {
            setExporting(false);
        }
        const { tabAssignments, assignmentsByProfessor, quotaByProfessor, activeProfessors } = data;
        const semesterText = `${tab.year}.${SEMESTER_LABELS[tab.semester_] || tab.semester_}`;
        const majorOf = (course) => course?.course_curriculum?.curriculum?.major?.major_name;
        const majorColumns = [...new Set(tabAssignments
            .filter((a) => masterOf(a.course)?.course_type !== 'GRADUATE')
            .map((a) => majorOf(a.course))
            .filter(Boolean))]
            .sort((a, b) => a.localeCompare(b, 'ko'));
        const columns = [
            '책임학점', '담당학점', '비고', '성명',
            ...majorColumns,
            '기타(자율/연계/융합/교양)', '책임시수 미포함', '연구윤리 개설여부', '대학원', '계약학과',
            '책임시수 미포함학점', '시간표 편성시 유의사항',
        ];
        const columnOf = (course) => {
            if (masterOf(course)?.course_type === 'GRADUATE') return columns.indexOf('대학원');
            const index = majorColumns.indexOf(majorOf(course));
            return index >= 0 ? 4 + index : columns.indexOf('기타(자율/연계/융합/교양)');
        };

        const rows = [...activeProfessors]
            .sort((a, b) => professorName(a).localeCompare(professorName(b), 'ko'))
            .map((professor) => {
                const row = columns.map(() => '');
                const list = [...(assignmentsByProfessor[professor.id] || [])]
                    .sort((a, b) => (masterOf(a.course)?.course_name || '').localeCompare(masterOf(b.course)?.course_name || '', 'ko'));
                list.forEach((a) => {
                    const name = masterOf(a.course)?.course_name + (a.course.language === 'ENGLISH' ? '(영어)' : '');
                    const column = columnOf(a.course);
                    row[column] = row[column] ? `${row[column]}\n${name}` : name;
                });
                row[0] = quotaByProfessor[professor.id]?.quota_value ?? '';
                row[3] = professorName(professor);
                row[1] = list.reduce((sum, a) => sum + (masterOf(a.course)?.credit ?? 0), 0);
                return row;
            });

        const worksheet = XLSX.utils.aoa_to_sheet([
            [`${semesterText} 개설전공별 담당교수 배정`],
            columns,
            ...rows,
        ]);
        worksheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: columns.length - 1 } }];
        worksheet['!cols'] = columns.map((_, index) => ({ wch: index < 4 ? 10 : 24 }));
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, courseSheet(data, semesterText, majorOf), `${semesterText} 교과목별배정`);
        XLSX.utils.book_append_sheet(workbook, worksheet, `${semesterText} 담당교수별배정`);
        XLSX.writeFile(workbook, `${semesterText}_교과목별_교수별배정.xlsx`);
    };

    const autoAssign = async () => {
        const label = `${tab.year}년 ${SEMESTER_LABELS[tab.semester_] || tab.semester_}`;
        if (offeredAssignmentCount > 0) return alert(`${label}에 이미 배정 ${offeredAssignmentCount}건이 있습니다.`);
        if (!window.confirm(`${label} 교수 배정을 선호도 기준으로 자동 실행할까요?`)) return;
        setAutoAssigning(true);
        try {
            await axios.post(`/api/course-assignments/auto/${tab.id}`);
            await refreshAssignments();
            alert('교수 배정을 완료했습니다.');
        } catch (error) {
            alert('교수 배정 자동 실행 실패\n' + (error.response?.data?.message || error.message));
        }
        setAutoAssigning(false);
    };

    const assign = async (courseId) => {
        if (!selectedProfessor || !courseId) return;
        setSaving(true);
        try {
            await axios.post('/api/course-assignments', {
                course_id: Number(courseId),
                professor_id: selectedProfessor.id,
            });
            await refreshAssignments();
            setManualCourseId('');
        } catch (error) {
            alert(error.response?.status === 409
                ? '이미 이 교수에게 배정된 분반입니다.'
                : '배정 실패\n' + (error.response?.data?.message || error.message));
        } finally {
            setSaving(false);
        }
    };

    const unassign = async (assignment) => {
        if (!window.confirm(`${courseText(assignment.course)} 배정을 해제할까요?`)) return;
        setSaving(true);
        try {
            await axios.delete(`/api/course-assignments/${assignment.id}`);
            await refreshAssignments();
        } catch (error) {
            alert('배정 해제 실패\n' + (error.response?.data?.message || error.message));
        } finally {
            setSaving(false);
        }
    };

    if (loading) {
        return <div className="Container">로딩 중...</div>;
    }
    if (!tab) {
        return <div className="Container"><h1 className="page_title">과목 배정 관리</h1><p>활성 상태인 학기가 없습니다.</p></div>;
    }

    return (
        <div className="Container">
            <div className="Header">
                <div>
                    <h1 className="page_title">과목 배정 관리</h1>
                    <p className="page_subtitle">교수별로 학기 담당 분반을 배정하는 페이지입니다.</p>
                </div>
            </div>

            <div className="search_container">
                <img src={searchIcon} alt="검색 아이콘" className="search_icon_img" />
                <input
                    type="text" className="search_input" placeholder="검색어를 입력해주세요." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} />
            </div>

            <div className="tab_row">
                <div className="semester_actions">
                    <label className="active-semester-picker">
                        조회 학기
                        <select value={tab.id} disabled={saving || autoAssigning} onChange={(event) => { setSelectedSemesterId(Number(event.target.value)); closePanel(); }}>
                            {activeSemesters.map((semester) => (
                                <option key={semester.id} value={semester.id}>
                                    {semester.year}년 {SEMESTER_LABELS[semester.semester_] || semester.semester_}
                                </option>
                            ))}
                        </select>
                    </label>
                    <button
                        type="button"
                        className="auto_assign_btn"
                        onClick={autoAssign}
                        disabled={saving || autoAssigning || offeredAssignmentCount > 0}
                        title={offeredAssignmentCount > 0 ? `이미 배정 ${offeredAssignmentCount}건이 있습니다.` : undefined}>
                        {autoAssigning ? '배정 중…' : offeredAssignmentCount > 0 ? `배정 완료 (${offeredAssignmentCount}건)` : '교수 배정 자동 실행'}
                    </button>
                    <button type="button" className="auto_assign_btn" onClick={exportExcel} disabled={!tab || exporting}>
                        {exporting ? '내보내는 중…' : '엑셀 내보내기'}
                    </button>
                </div>
                <div className="assign_side">
                    <div className="assign_summary">
                        분반 배정 <strong>{assignedCourseCount}</strong> / {tabCourses.length}
                    </div>
                    <label className="unassigned_toggle">
                        <input type="checkbox" checked={onlyUnassigned} onChange={(e) => setOnlyUnassigned(e.target.checked)} />
                        배정 없는 교수만 보기
                    </label>
                </div>
            </div>

            <div className="table_container">
                <table className="course_table">
                    <thead>
                        <tr>
                            <th style={{ width: '5%' }}>#</th>
                            <th style={{ width: '12%' }}>교수명</th>
                            <th style={{ width: '10%' }}>직위</th>
                            <th style={{ width: '12%' }}>배정/책임시수</th>
                            <th>배정 과목</th>
                        </tr>
                    </thead>
                    <tbody>
                        {filteredProfessors.length > 0 ? (
                            filteredProfessors.map((p, index) => {
                                const assigned = assignmentsByProfessor[p.id] || [];
                                const load = loadOf(p.id);
                                const assignedText = assigned.map((a) => courseText(a.course)).join(', ');
                                return (
                                    <tr
                                        key={p.id}
                                        className={`clickable_row ${selectedProfessorId === p.id ? 'selected' : ''}`}
                                        onClick={() => openPanel(p.id)}
                                        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPanel(p.id); } }}
                                        tabIndex={0}
                                    >
                                        <td className="col_id">{String(index + 1).padStart(3, '0')}</td>
                                        <td className="col_name">{professorName(p)}</td>
                                        <td>{positionText(p)}</td>
                                        <td className={load.over ? 'over_cell' : ''}>{load.text}</td>
                                        <td
                                            className={`ellipsis_cell left_cell ${assigned.length ? 'assigned_cell' : 'unassigned_cell'}`}
                                            title={assignedText}
                                        >
                                            {assigned.length ? assignedText : '배정 없음'}
                                        </td>
                                    </tr>
                                );
                            })
                        ) : (
                            <tr>
                                <td colSpan="5" className="no_data">검색 결과가 없습니다.</td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>

            {selectedProfessor && <div className="panel_overlay" onClick={closePanel} />}
            <aside className={`side_panel ${selectedProfessor ? 'open' : ''}`} aria-hidden={!selectedProfessor}>
                {selectedProfessor && (
                    <>
                        <div className="panel_header">
                            <div>
                                <h2>{professorName(selectedProfessor)}</h2>
                                <p className="panel_subtitle">
                                    {positionText(selectedProfessor)} · {tab.label} · 배정/책임 <span className={selectedLoad.over ? 'over_quota' : ''}>{selectedLoad.text}</span>
                                </p>
                            </div>
                            <button type="button" className="panel_close" onClick={closePanel} aria-label="닫기">×</button>
                        </div>

                        <section className="panel_section">
                            <h3>배정된 과목</h3>
                            {selectedAssignments.length > 0 ? (
                                <ul className="item_list">
                                    {selectedAssignments.map((a) => {
                                        const master = masterOf(a.course);
                                        return (
                                            <li key={a.id}>
                                                <div>
                                                    <span className="item_name">{courseText(a.course)}</span>
                                                    <span className="item_meta">{master?.course_code} · {master?.credit}-{master?.lecture}-{master?.practice}</span>
                                                </div>
                                                <button type="button" className="btn btn_outline" disabled={saving} onClick={() => unassign(a)}>해제</button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="panel_empty">아직 배정된 과목이 없습니다.</p>
                            )}
                        </section>

                        <section className="panel_section">
                            <h3>선호 제출 과목</h3>
                            {selectedPreferences.length > 0 ? (
                                <ul className="item_list">
                                    {selectedPreferences.map((pref) => {
                                        const already = selectedCourseIds.has(pref.course.id);
                                        return (
                                            <li key={pref.id}>
                                                <div>
                                                    <span className="item_name">{pref.priority}순위 {courseText(pref.course)}</span>
                                                    <span className="item_meta">{otherProfessorsText(pref.course.id)}</span>
                                                </div>
                                                <button type="button" className="btn" disabled={saving || already} onClick={() => assign(pref.course.id)}>
                                                    {already ? '배정됨' : '배정'}
                                                </button>
                                            </li>
                                        );
                                    })}
                                </ul>
                            ) : (
                                <p className="panel_empty">이 학기에 제출한 선호도가 없습니다.</p>
                            )}
                        </section>

                        <section className="panel_section">
                            <h3>직접 선택</h3>
                            <div className="manual_assign">
                                <select value={manualCourseId} onChange={(e) => setManualCourseId(e.target.value)} aria-label="배정할 분반 선택">
                                    <option value="">분반 선택</option>
                                    {selectableCourses.map((c) => (
                                        <option key={c.id} value={c.id}>
                                            {courseText(c)} · {otherProfessorsText(c.id)}
                                        </option>
                                    ))}
                                </select>
                                <button type="button" className="btn" disabled={saving || !manualCourseId} onClick={() => assign(manualCourseId)}>배정</button>
                            </div>
                        </section>
                    </>
                )}
            </aside>
        </div>
    );
}
