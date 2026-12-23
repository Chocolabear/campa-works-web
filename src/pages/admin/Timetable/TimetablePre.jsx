import './TimetablePre.css';
import { useState, useEffect, useRef } from 'react';
import {useNavigate} from 'react-router-dom';
import axios from 'axios';
import { latestActiveSemester, SEMESTER_LABELS, sortSemestersNewestFirst } from '../../../utils/semester';
const hhmm = (time) => (time || '').slice(0, 5);
const CELL_MIN = 30;
const toHHMM = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
const CELL_TIMES = Array.from({ length: (13 * 60) / CELL_MIN }, (_, i) => toHHMM(9 * 60 + i * CELL_MIN));
const MODEL_COLORS = [
    { label: '빨강', value: '#FFB3BA' },
    { label: '주황', value: '#FFDFBA' },
    { label: '노랑', value: '#FFFFBA' },
    { label: '초록', value: '#BAFFC9' },
    { label: '파랑', value: '#BAE1FF' },
    { label: '보라', value: '#D7BAFF' },
];

const EXTRA_COLORS = [
    { label: '분홍', value: '#F48FB1' },
    { label: '청록', value: '#4DB6AC' },
    { label: '연두', value: '#D4E157' },
    { label: '갈색', value: '#BCAAA4' },
    { label: '남색', value: '#7986CB' },
    { label: '회색', value: '#B0BEC5' },
    { label: '진빨강', value: '#E57373' },
    { label: '진주황', value: '#FF8A65' },
    { label: '진노랑', value: '#FFD54F' },
    { label: '진초록', value: '#81C784' },
    { label: '진파랑', value: '#64B5F6' },
    { label: '진보라', value: '#BA68C8' },
];

const GRID_START = 9 * 60;
const toMin = (time) => { const [h, m] = time.split(':').map(Number); return h * 60 + m; };

const layoutBlocks = (blocks) => {
    const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
    const clusters = [];
    let clusterEnd = -1;
    sorted.forEach((block) => {
        if (block.start >= clusterEnd) clusters.push([]);
        clusters.at(-1).push(block);
        clusterEnd = Math.max(clusterEnd, block.end);
    });

    clusters.forEach((cluster) => {
        const lanes = [];
        const bySize = [...cluster].sort((a, b) => a.size - b.size || a.start - b.start);
        bySize.forEach((block) => {
            let lane = lanes.findIndex((laneBlocks) =>
                laneBlocks.every((other) => other.end <= block.start || other.start >= block.end));
            if (lane === -1) {
                lanes.push([]);
                lane = lanes.length - 1;
            }
            lanes[lane].push(block);
            block.lane = lane;
        });
        cluster.forEach((block) => {
            block.lanes = lanes.length;
        });
    });
    return sorted;
};

const MODEL_LABELS = { 180: 'B', 240: 'A' };

const modelColor = (id) => `hsl(${(id * 137.5) % 360}, 60%, 82%)`;

const mergeRuns = (ranges) => ranges
    .sort((a, b) => a.start - b.start)
    .reduce((runs, range) => {
        const last = runs.at(-1);
        if (last && last.end === range.start) last.end = range.end;
        else runs.push({ ...range });
        return runs;
    }, []);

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
    const [generating, setGenerating] = useState(false);
    const [activeSemesters, setActiveSemesters] = useState([]);
    const [selectedSemesterId, setSelectedSemesterId] = useState(null);
    const [models, setModels] = useState([]);
    const [panelOpen, setPanelOpen] = useState(false);
    const [panelTab, setPanelTab] = useState('view');
    const [hoveredModel, setHoveredModel] = useState(null);
    const [cellColors, setCellColors] = useState({});
    const [activeColor, setActiveColor] = useState(0);
    const [colors, setColors] = useState(MODEL_COLORS);
    const [saving, setSaving] = useState(false);
    const dragPaint = useRef(null);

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

    useEffect(() => {
        const stopDrag = () => { dragPaint.current = null; };
        window.addEventListener('pointerup', stopDrag);
        return () => window.removeEventListener('pointerup', stopDrag);
    }, []);

    const dayLabel = (key) => days.find((d) => d.key === key)?.label || key;

    const slotRanges = (slots) => {
        const order = (key) => days.findIndex((d) => d.key === key);
        const sorted = [...slots].sort((a, b) => order(a.day_of_week) - order(b.day_of_week) || a.start_time.localeCompare(b.start_time));
        const ranges = [];
        sorted.forEach((slot) => {
            const last = ranges.at(-1);
            if (last && last.day === slot.day_of_week && last.end === hhmm(slot.start_time)) last.end = hhmm(slot.end_time);
            else ranges.push({ day: slot.day_of_week, start: hhmm(slot.start_time), end: hhmm(slot.end_time) });
        });
        return ranges.map((r) => `${dayLabel(r.day)} ${r.start}~${r.end}`).join(' / ');
    };

    const currentSemester = activeSemesters.find((semester) => semester.id === selectedSemesterId) || latestActiveSemester(activeSemesters);

    const paintCell = (key, { color, add }) => {
        setCellColors((prev) => {
            const current = prev[key] ?? [];
            if (current.includes(color) === add) return prev;
            const next = { ...prev, [key]: add ? [...current, color] : current.filter((c) => c !== color) };
            if (next[key].length === 0) delete next[key];
            return next;
        });
    };

    const startPaint = (key) => {
        const mode = { color: activeColor, add: !(cellColors[key] ?? []).includes(activeColor) };
        paintCell(key, mode);
        return mode;
    };

    const handleCellPointerDown = (e, key) => {
        e.preventDefault();
        e.currentTarget.releasePointerCapture(e.pointerId);
        dragPaint.current = startPaint(key);
    };

    const handleCellPointerEnter = (key) => {
        if (dragPaint.current !== null) paintCell(key, dragPaint.current);
    };

    const handleCellHover = (e, dayKey, time, editable) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const x = (e.clientX - rect.left) / rect.width;
        const minute = toMin(time);
        const block = dayBlocks(dayKey, editable).find((b) => {
            if (!b.registered) return false;
            if (minute < b.start || minute >= b.end) return false;
            return x >= b.lane / b.lanes && x < (b.lane + 1) / b.lanes;
        });
        setHoveredModel(block?.modelId ?? null);
    };

    const addColor = () => {
        setColors((prev) => [...prev, EXTRA_COLORS[prev.length - MODEL_COLORS.length]
            ?? { label: `색 ${prev.length + 1}`, value: `hsl(${(prev.length * 137.5 + 20) % 360}, 55%, 60%)` }]);
        setActiveColor(colors.length);
    };

    const usedColors = colors
        .map((color, index) => ({ ...color, index, count: Object.values(cellColors).filter((colors) => colors.includes(index)).length }))
        .filter((color) => color.count > 0);

    const modelName = (model) => {
        const letter = MODEL_LABELS[model.total_min];
        if (!letter) return `#${model.id}`;
        const sameSize = models
            .filter((m) => m.total_min === model.total_min)
            .sort((a, b) => a.id - b.id);
        const number = sameSize.findIndex((m) => m.id === model.id) + 1;
        return `${letter}${number}`;
    };

    const dayBlocks = (dayKey, editable) => layoutBlocks([
        ...models.flatMap((model) => mergeRuns(model.slots
            .filter((slot) => slot.day_of_week === dayKey)
            .map((slot) => ({ start: toMin(slot.start_time), end: toMin(slot.end_time) })))
            .map((run) => ({
                ...run,
                id: `m${model.id}-${run.start}`,
                modelId: model.id,
                label: modelName(model),
                color: modelColor(model.id),
                registered: true,
                size: model.total_min,
            }))),
        ...(editable ? usedColors : []).flatMap((color) => mergeRuns(CELL_TIMES
            .filter((time) => (cellColors[`${dayKey}-${time}`] ?? []).includes(color.index))
            .map((time) => ({ start: toMin(time), end: toMin(time) + CELL_MIN })))
            .map((run) => ({
                ...run,
                id: `c${color.index}-${run.start}`,
                color: color.value,
                size: color.count * CELL_MIN,
            }))),
    ]);

    const handleSaveModel = async (e) => {
        e.preventDefault();
        if (usedColors.length === 0) return alert('시간 칸을 하나 이상 선택해주세요.');
        setSaving(true);
        const failed = [];
        for (const color of usedColors) {
            const keys = days.flatMap((day) => CELL_TIMES
                .map((time) => `${day.key}-${time}`)
                .filter((key) => cellColors[key]?.includes(color.index)));
            try {
                await axios.post('/api/basic-timetables', {
                    slots: keys.reduce((slots, key) => {
                        const [day, time] = key.split('-');
                        const [hours, minutes] = time.split(':').map(Number);
                        const end_time = `${toHHMM(hours * 60 + minutes + CELL_MIN)}:00`;
                        const last = slots.at(-1);
                        if (last && last.day_of_week === day && last.end_time === `${time}:00`) last.end_time = end_time;
                        else slots.push({ day_of_week: day, start_time: `${time}:00`, end_time });
                        return slots;
                    }, []),
                });
                setCellColors((prev) => {
                    const next = { ...prev };
                    keys.forEach((key) => {
                        next[key] = next[key].filter((c) => c !== color.index);
                        if (next[key].length === 0) delete next[key];
                    });
                    return next;
                });
            } catch (error) {
                failed.push(`${color.label}: ${error.response?.data?.message || error.message}`);
            }
        }
        await fetchModels();
        setSaving(false);
        if (failed.length > 0) alert('모형 등록 실패\n' + failed.join('\n'));
    };

    const handleAutoTimetable = async () => {
        const label = `${currentSemester.year}년 ${SEMESTER_LABELS[currentSemester.semester_] || currentSemester.semester_}`;
        if (!window.confirm(`${label} 시간표를 자동 생성할까요?\n이미 시간표가 있는 배정은 건너뜁니다.`)) return;
        setGenerating(true);
        try {
            await axios.post(`/api/timetables/auto/${currentSemester.id}`);
            alert('시간표를 생성했습니다.');
        } catch (error) {
            alert('시간표 자동 생성 실패\n' + (error.response?.data?.message || error.message));
        }
        try {
            const { data } = await axios.get('/api/timetables');
            setTimetables(data);
        } catch (error) {
            console.error('Error refreshing timetables:', error);
        }
        setGenerating(false);
    };

    const handleDeleteModel = async (model) => {
        if (!window.confirm(`모형 ${modelName(model)}을 삭제할까요?`)) return;
        try {
            await axios.delete(`/api/basic-timetables/${model.id}`);
            await fetchModels();
        } catch (error) {
            alert('모형 삭제 실패\n' + (error.response?.data?.message || error.message));
        }
    };


    const renderGrid = (editable) => (
        <div
            className={`model_grid${editable ? '' : ' view'}`}
            role="grid"
            aria-label="기본 시간 모형 격자"
            onPointerLeave={() => setHoveredModel(null)}>
            <div className="model_grid_corner"/>
            {days.map((day) => (
                <div key={day.key} className="model_grid_day">{day.label}</div>
            ))}
            {CELL_TIMES.map((time) => (
                <div key={time} className="model_grid_row" role="row">
                    <div className="model_grid_time">
                        {time.endsWith(':00') && <span>{time}</span>}
                        {time === CELL_TIMES.at(-1) && <span className="end">{toHHMM(9 * 60 + CELL_TIMES.length * CELL_MIN)}</span>}
                    </div>
                    {days.map((day) => {
                        const key = `${day.key}-${time}`;
                        const colorLabels = (cellColors[key] ?? []).map((c) => colors[c].label);
                        if (!editable) return <div key={key} role="gridcell" className={`model_cell read${time.endsWith(':30') ? ' hour_end' : ''}`} onPointerMove={(e) => handleCellHover(e, day.key, time, editable)} />;
                        return (
                            <button
                                key={key}
                                type="button"
                                role="gridcell"
                                aria-selected={colorLabels.length > 0}
                                aria-label={`${day.label} ${time}${colorLabels.length ? ` ${colorLabels.join(' ')}` : ''}`}
                                className={`model_cell${time.endsWith(':30') ? ' hour_end' : ''}`}
                                onPointerDown={(e) => handleCellPointerDown(e, key)}
                                onPointerEnter={() => handleCellPointerEnter(key)}
                                onPointerMove={(e) => handleCellHover(e, day.key, time, editable)}
                                onClick={(e) => {
                                    if (e.detail === 0) startPaint(key);
                                }} />
                        );
                    })}
                </div>
            ))}
            {days.map((day, dayIndex) => (
                <div
                    key={day.key}
                    className="model_day_layer"
                    aria-hidden="true"
                    style={{ gridColumn: `${dayIndex + 2} / span 1`, gridRow: `2 / span ${CELL_TIMES.length}` }}>
                    {dayBlocks(day.key, editable).map((block) => (
                        <div
                            key={block.id}
                            className={`model_block${block.registered ? ' registered' : ''}${block.registered && block.modelId === hoveredModel ? ' highlight' : ''}`}
                            style={{
                                top: `${((block.start - GRID_START) / (CELL_TIMES.length * CELL_MIN)) * 100}%`,
                                height: `${((block.end - block.start) / (CELL_TIMES.length * CELL_MIN)) * 100}%`,
                                left: `${(block.lane / block.lanes) * 100}%`,
                                width: `${100 / block.lanes}%`,
                                backgroundColor: block.color,
                            }}>
                            {block.label}
                        </div>
                    ))}
                </div>
            ))}
        </div>
    );

    const renderModelList = (deletable) => (
        models.length > 0 ? (
            <ul className="model_list">
                {models.map((model) => (
                    <li key={model.id}>
                        <div>
                            <span className="model_name"><i className="model_swatch" style={{ backgroundColor: modelColor(model.id) }} />{modelName(model)} {model.total_min}분</span>
                            <span className="model_slots">
                                {slotRanges(model.slots)}
                            </span>
                        </div>
                        {deletable && <button type="button" className="slot_remove" onClick={() => handleDeleteModel(model)} aria-label={`모형 ${model.id} 삭제`}>×</button>}
                    </li>
                ))}
            </ul>
        ) : (
            <p className="panel_empty">등록된 모형이 없습니다.</p>
        )
    );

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
                <button type="button" className="model_btn" onClick={() => setPanelOpen(true)}>
                    <span>+</span>
                    기본 시간 모형
                </button>
            </div>

            <div className="semester_row">
                <label className="active_semester_picker">
                    조회 학기
                    <select
                        value={currentSemester?.id ?? ''}
                        onChange={(event) => setSelectedSemesterId(Number(event.target.value))}
                        disabled={activeSemesters.length === 0 || generating}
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
                <button type="button" className="model_btn outline" onClick={handleAutoTimetable} disabled={!currentSemester || generating}>
                    {generating ? '시간표 생성 중…' : '시간표 자동 생성'}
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

            <div className="semester_tabs" role="tablist" aria-label="기본 시간 모형 메뉴">
                {[{ key: 'view', label: '열람' }, { key: 'register', label: '등록' }].map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        aria-selected={panelTab === tab.key}
                        className={`semester_tab ${panelTab === tab.key ? 'active' : ''}`}
                        onClick={() => setPanelTab(tab.key)}>
                            {tab.label}
                    </button>
                ))}
            </div>

            {panelTab === 'view' ? (
            <section className="panel_section">
                <h3>등록된 모형 ({models.length})</h3>
                {models.length > 0 && renderGrid(false)}
                {renderModelList(false)}
            </section>
            ) : (<>
            <section className="panel_section">
                <h3>새 모형</h3>
                <p className="model_hint">색상별로 모형을 구분해 한 번에 여러 모형을 등록할 수 있습니다. 색상마다 별도의 모형으로 저장됩니다.</p>
                <form onSubmit={handleSaveModel}>
                    <div className="model_colors" role="radiogroup" aria-label="모형 색">
                        {colors.map((color, index) => (
                            <button
                                key={color.value}
                                type="button"
                                role="radio"
                                aria-checked={activeColor === index}
                                aria-label={color.label}
                                title={color.label}
                                className={`model_color ${activeColor === index ? 'active' : ''}`}
                                style={{ backgroundColor: color.value }}
                                onClick={() => setActiveColor(index)} />
                        ))}
                        <button type="button" className="model_color add" aria-label="색 추가" title="색 추가" onClick={addColor}>+</button>
                    </div>
                    {renderGrid(true)}
                    <p className="model_grid_summary">
                        {usedColors.length > 0
                            ? usedColors.map((color) => `${color.label} ${color.count}칸 · ${color.count * CELL_MIN}분`).join(' / ')
                            : '선택 0칸 · 총 0분'}
                    </p>
                    <div className="slot_actions">
                        <button type="button" className="model_btn outline" onClick={() => setCellColors({})} disabled={usedColors.length === 0}>선택 초기화</button>
                        <button type="submit" className="model_btn" disabled={saving || usedColors.length === 0}>
                            저장{usedColors.length > 1 ? ` (${usedColors.length}개 모형)` : ''}
                        </button>
                    </div>
                </form>
            </section>

            <section className="panel_section">
                <h3>등록된 모형 ({models.length})</h3>
                {renderModelList(true)}
            </section>
            </>)}
        </aside>
    </div>
    );
}
