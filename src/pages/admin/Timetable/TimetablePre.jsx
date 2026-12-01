import './TimetablePre.css';
import { useState, useEffect } from 'react';
import {useNavigate} from 'react-router-dom';
import axios from 'axios';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';
const emptySlot = () => ({ day_of_week: 'MON', start_time: '09:00', end_time: '10:15' });
const hhmm = (time) => (time || '').slice(0, 5);

export default function TimetablePre() {
    const navigate = useNavigate();

    const days = [
        {key: 'MON', label: '월'},
        {key: 'TUE', label: '화'},
        {key: 'WED', label: '수'},
        {key: 'THU', label: '목'},
        {key: 'FRI', label: '금'},
        {key: 'SAT', label: '토'}
    ];

    const courseColors = [
        '#FFB3BA',
        '#FFDFBA',
        '#FFFFBA',
        '#BAFFC9',
        '#BAE1FF',
        '#D7BAFF',
        '#FFBAE1'
    ];

    const [selectedBuilding, setSelectedBuilding] = useState('');
    const [selectedFloor, setSelectedFloor] = useState('');
    const [classrooms, setClassrooms] = useState([]);
    const [timetables, setTimetables] = useState([]);
    const [activeSemesters, setActiveSemesters] = useState([]);
    const [selectedSemesterId, setSelectedSemesterId] = useState(null);
    const [models, setModels] = useState([]);
    const [panelOpen, setPanelOpen] = useState(false);
    const [slots, setSlots] = useState([emptySlot()]);
    const [saving, setSaving] = useState(false);

    const fetchModels = async () => {
        try {
            setModels((await axios.get('/api/basic-timetables')).data);
        } catch (error) {
            console.error('Error fetching basic timetables:', error);
        }
    };

    useEffect(() => {
        const loadAll = async () => {
            try {
                const [classroomRes, timetableRes, modelRes, semesterRes] = await Promise.all([
                    axios.get('/api/classrooms'),
                    axios.get('/api/timetables'),
                    axios.get('/api/basic-timetables'),
                    axios.get('/api/semesters', { params: { semester_status: 'ACTIVE' } }),
                ]);
                setClassrooms(classroomRes.data);
                setTimetables(timetableRes.data);
                setModels(modelRes.data);
                const active = sortSemestersNewestFirst(semesterRes.data.filter((semester) => semester.semester_status === 'ACTIVE'));
                setActiveSemesters(active);
                setSelectedSemesterId(latestActiveSemester(active)?.id ?? null);
            } catch (error) {
                console.error('Error fetching timetable data:', error);
            }
        };
        loadAll();
    }, []);

    const dayLabel = (key) => days.find((d) => d.key === key)?.label || key;

    const updateSlot = (index, field, value) => {
        setSlots((prev) => prev.map((slot, i) => (i === index ? { ...slot, [field]: value } : slot)));
    };

    const currentSemester = activeSemesters.find((semester) => semester.id === selectedSemesterId) || latestActiveSemester(activeSemesters);

    const handleSaveModel = async (e) => {
        e.preventDefault();
        if (slots.length === 0) return alert('수업 칸을 하나 이상 추가해주세요.');
        if (slots.some((slot) => !slot.start_time || !slot.end_time || slot.start_time >= slot.end_time)) {
            return alert('각 칸의 종료 시각은 시작 시각보다 늦어야 합니다.');
        }
        setSaving(true);
        try {
            await axios.post('/api/basic-timetables', {
                slots: slots.map((slot) => ({
                    day_of_week: slot.day_of_week,
                    start_time: `${slot.start_time}:00`,
                    end_time: `${slot.end_time}:00`,
                })),
            });
            await fetchModels();
            setSlots([emptySlot()]);
        } catch (error) {
            alert('모형 등록 실패\n' + (error.response?.data?.message || error.message));
        } finally {
            setSaving(false);
        }
    };

    const handleDeleteModel = async (model) => {
        if (!window.confirm(`모형 #${model.id}을 삭제할까요?`)) return;
        try {
            await axios.delete(`/api/basic-timetables/${model.id}`);
            await fetchModels();
        } catch (error) {
            alert('모형 삭제 실패\n' + (error.response?.data?.message || error.message));
        }
    };


    const floorOf = (room) => {
        if (/^B\d/i.test(room)) return `지하 ${room[1]}층`;
        const digit = room.match(/^\d/);
        return digit ? `${digit[0]}층` : '기타';
    };
    const floorRank = (floor) => {
        if (floor.startsWith('지하')) return -Number(floor.match(/\d+/)[0]);
        const number = floor.match(/\d+/);
        return number ? Number(number[0]) : -99;
    };

    const buildingData = {};
    classrooms.forEach((classroom) => {
        const floor = floorOf(classroom.room);
        buildingData[classroom.building] ||= {};
        (buildingData[classroom.building][floor] ||= []).push(classroom.room);
    });
    Object.values(buildingData).forEach((floors) => {
        Object.values(floors).forEach((rooms) => rooms.sort((x, y) => x.localeCompare(y, 'ko', { numeric: true })));
    });
    const buildingNames = Object.keys(buildingData).sort();
    const floorNames = (building) => Object.keys(buildingData[building] || {}).sort((x, y) => floorRank(y) - floorRank(x));

    const currentBuilding = buildingData[selectedBuilding] ? selectedBuilding : buildingNames[0] || '';
    const currentFloor = buildingData[currentBuilding]?.[selectedFloor] ? selectedFloor : floorNames(currentBuilding)[0] || '';

    const timetable = timetables
        .filter((item) => {
            const curriculum = item.assignment?.course?.course_curriculum?.curriculum;
            return currentSemester && curriculum?.semester?.semester_ === currentSemester.semester_ &&
                curriculum.semester.year + curriculum.grade - 1 === currentSemester.year;
        })
        .map((item) => ({
            id: item.assignment.course.id,
            building: item.classroom.building,
            floor: floorOf(item.classroom.room),
            room: item.classroom.room,
            course_name: item.assignment.course.course_curriculum.master_course_id?.course_name || '-',
            professor_name: item.assignment.professor?.user?.username || '-',
            day_of_week: item.day_of_week,
            start_time: item.start_time.slice(0, 5),
            end_time: item.end_time.slice(0, 5),
        }));

    const getCourseColor = (id) => {
        return courseColors[(id - 1) % courseColors.length];
    };

    const timeToMinutes = (time) => {
        const [hours, minutes] = time.split(':').map(Number);
        return (hours-9) * 60 + minutes;
    };

    const calculateMiniPosition = (startTime, endTime) => {
        const totalMinutes = 13 * 60;
        const start = timeToMinutes(startTime);
        const end = timeToMinutes(endTime);
        return {
            top: `${(start / totalMinutes) * 100}%`,
            height: `${((end - start) / totalMinutes) * 100}%`
        };
    };

    const handleBuildingChange = (building) => {
        setSelectedBuilding(building);
        setSelectedFloor(floorNames(building)[0] || '');
    };

    const handleRoomClick = (room) => {
        const roomTimetable = timetable.filter(
            (item) =>
                item.building === currentBuilding &&
                item.floor === currentFloor &&
                item.room === room
        );
        navigate(`/timetable/${encodeURIComponent(currentBuilding)}/${encodeURIComponent(currentFloor)}/${encodeURIComponent(room)}`, {
            state: {
                timetable: roomTimetable
            }
        });
    };

    const rooms = buildingData[currentBuilding]?.[currentFloor] || [];

    return (
        <div className="room_timetable_container">
            <div className="room_timetable_top">
                <div className="room_timetable_header">
                    <h1>시간표 관리</h1>
                    <p>시간표를 확인하고 관리할 수 있습니다.</p>
                </div>
                <label className="active_semester_picker">
                    조회 학기
                    <select
                        value={currentSemester?.id ?? ''}
                        onChange={(event) => setSelectedSemesterId(Number(event.target.value))}
                        disabled={activeSemesters.length === 0}
                    >
                        {activeSemesters.length === 0 ? (
                            <option value="">활성 학기 없음</option>
                        ) : activeSemesters.map((semester) => (
                            <option key={semester.id} value={semester.id}>
                                {semester.year}년 {SEMESTER_LABELS[semester.semester_] || semester.semester_}
                            </option>
                        ))}
                    </select>
                </label>
                <button type="button" className="model_btn" onClick={() => setPanelOpen(true)}>
                    <span>+</span>
                    기본 시간 모형
                </button>
            </div>

            {!currentSemester && <p role="status">활성 상태인 학기가 없습니다.</p>}

            <div className="semester_tabs" role="tablist" aria-label="건물">
                {buildingNames.map((building) => (
                    <button
                        key={building}
                        type="button"
                        role="tab"
                        aria-selected={currentBuilding === building}
                        className={`semester_tab ${currentBuilding === building ? 'active' : ''}`}
                        onClick={() => handleBuildingChange(building)}>
                            {building}
                    </button>
                ))}
            </div>

            <div className="semester_tabs floor_group" role="tablist" aria-label="층">
                {floorNames(currentBuilding).map((floor) => (
                    <button
                        key={floor}
                        type="button"
                        role="tab"
                        aria-selected={currentFloor === floor}
                        className={`semester_tab ${currentFloor === floor ? 'active' : ''}`}
                        onClick={() => setSelectedFloor(floor)}>
                            {floor}
                    </button>
                ))}
            </div>

            <div className="room_grid">
                {rooms.map((room) => {
                    const roomTimetable = timetable.filter(
                        (item) =>
                            item.building === currentBuilding &&
                            item.floor === currentFloor &&
                            item.room === room
                    );
                return (
                    <div
                        className="room_item"
                        key={room}>
                        <div className = "mini_timetable"
                            onClick={() => handleRoomClick(room)}>
                            <div className="mini_header">
                                {days.map((day) => (
                                    <div className="mini_day_title"
                                    key={day.key}>
                                        {day.label}
                                    </div>
                                ))}
                            </div>

                            <div className="mini_body">
                                <div className="mini_grid_lines">
                                    {Array.from({ length: 13 }).map((_, index) => (
                                        <div
                                            key={index}
                                            className="mini_grid_line">
                                        </div>
                                    ))}
                                </div>

                                {days.map((day) => (
                                    <div
                                        key={day.key}
                                        className="mini_day_column">
                                        {roomTimetable.filter((item) => item.day_of_week === day.key).map((item) => {
                                            const position = calculateMiniPosition(item.start_time, item.end_time);
                                            return (
                                                <div 
                                                    key={`${item.id}-${item.day_of_week}`}
                                                    className="mini_course"
                                                    style={{
                                                        ...position,
                                                        backgroundColor: getCourseColor(item.id)}}
                                                    title={`${item.course_name} / ${item.professor_name}`}>
                                                    <span>
                                                        {item.course_name}
                                                    </span>
                                                </div>
                                            );
                                        })}
                                    </div>
                                ))}
                            </div>
                        </div>
                        <div className="room_number">
                            {room}
                    </div>
                </div>
                );
            })}
        </div>

        {panelOpen && <div className="panel_overlay" onClick={() => setPanelOpen(false)} />}
        <aside className={`side_panel ${panelOpen ? 'open' : ''}`} aria-hidden={!panelOpen}>
            <div className="panel_header">
                <h2>기본 시간 모형</h2>
                <button type="button" className="panel_close" onClick={() => setPanelOpen(false)} aria-label="닫기">×</button>
            </div>

            <section className="panel_section">
                <h3>새 모형</h3>
                <form onSubmit={handleSaveModel}>
                    {slots.map((slot, index) => (
                        <div className="slot_row" key={index}>
                            <select value={slot.day_of_week} onChange={(e) => updateSlot(index, 'day_of_week', e.target.value)} aria-label="요일">
                                {days.map((day) => (
                                    <option key={day.key} value={day.key}>{day.label}</option>
                                ))}
                            </select>
                            <input type="time" value={slot.start_time} onChange={(e) => updateSlot(index, 'start_time', e.target.value)} aria-label="시작 시각" />
                            <span>~</span>
                            <input type="time" value={slot.end_time} onChange={(e) => updateSlot(index, 'end_time', e.target.value)} aria-label="종료 시각" />
                            <button type="button" className="slot_remove" onClick={() => setSlots((prev) => prev.filter((_, i) => i !== index))} aria-label="칸 삭제">×</button>
                        </div>
                    ))}
                    <div className="slot_actions">
                        <button type="button" className="model_btn outline" onClick={() => setSlots((prev) => [...prev, emptySlot()])}>+ 칸 추가</button>
                        <button type="submit" className="model_btn" disabled={saving}>저장</button>
                    </div>
                </form>
            </section>

            <section className="panel_section">
                <h3>등록된 모형 ({models.length})</h3>
                {models.length > 0 ? (
                    <ul className="model_list">
                        {models.map((model) => (
                            <li key={model.id}>
                                <div>
                                    <span className="model_name">#{model.id} · {model.total_min}분</span>
                                    <span className="model_slots">
                                        {model.slots.map((slot) => `${dayLabel(slot.day_of_week)} ${hhmm(slot.start_time)}~${hhmm(slot.end_time)}`).join(' / ')}
                                    </span>
                                </div>
                                <button type="button" className="slot_remove" onClick={() => handleDeleteModel(model)} aria-label={`모형 ${model.id} 삭제`}>×</button>
                            </li>
                        ))}
                    </ul>
                ) : (
                    <p className="panel_empty">등록된 모형이 없습니다.</p>
                )}
            </section>
        </aside>
    </div>
    );
}
