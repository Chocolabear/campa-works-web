import { useState, useEffect, useRef } from 'react';
import './Classroom.css';
import * as XLSX from 'xlsx';
import axios from 'axios';
import downloadIcon from '../../../assets/icons/down.png';
import searchIcon from '../../../assets/icons/sear.png';

export default function Classroom() {
    const [searchTerm, setSearchTerm] = useState('');
    const [roomList, setRoomList] = useState([]);
    const [loading, setLoading] = useState(true);
    const fileInputRef = useRef(null);
    const [panelOpen, setPanelOpen] = useState(false);
    const [panelMode, setPanelMode] = useState('create');
    const [selectedRoom, setSelectedRoom] = useState(null);
    const [detailTab, setDetailTab] = useState('info');
    const [classroomFacilities, setClassroomFacilities] = useState([]);
    const [facilityCatalog, setFacilityCatalog] = useState([]);
    const [facilitiesLoading, setFacilitiesLoading] = useState(false);
    const [facilityError, setFacilityError] = useState('');
    const [facilityMessage, setFacilityMessage] = useState('');
    const [addFacilityOpen, setAddFacilityOpen] = useState(false);
    const [selectedFacilityId, setSelectedFacilityId] = useState('');
    const [addingFacility, setAddingFacility] = useState(false);
    const [deletingFacilityId, setDeletingFacilityId] = useState(null);
    const [form, setForm] = useState({ building: '', room: '', capacity: '' });
    const [roomEditing, setRoomEditing] = useState(false);
    const [roomSaving, setRoomSaving] = useState(false);
    const [roomDeleting, setRoomDeleting] = useState(false);
    const [roomEditForm, setRoomEditForm] = useState({ building: '', room: '', capacity: '', is_available: true });
    const [sortConfig, setSortConfig] = useState({ key: null, direction: 'asc' });

    const handleSort = (key) => {
        setSortConfig((prev) => ({ key, direction: prev.key === key && prev.direction === 'asc' ? 'desc' : 'asc' }));
    };

    useEffect(() => {
        const fetchRooms = async () => {
            try {
                const response = await axios.get('/api/classrooms');
                setRoomList(response.data);
            } catch (error) {
                console.error('Error fetching lecture rooms:', error);
            } finally {
                setLoading(false);
            }
        };
        fetchRooms();
    }, []);

    const filteredData = roomList.filter(
        (item) =>
          item.building?.toLowerCase().includes(searchTerm.toLowerCase()) || item.room?.includes(searchTerm));

    const compareValues = (a, b) => {
        if (typeof a === 'number' && typeof b === 'number') return a - b;
        if (typeof a === 'boolean') return a === b ? 0 : a ? -1 : 1;
        return String(a).localeCompare(String(b), 'ko', { numeric: true });
    };

    const sortedData = sortConfig.key
        ? [...filteredData].sort((a, b) => {
            const result = compareValues(a[sortConfig.key] ?? '', b[sortConfig.key] ?? '');
            return sortConfig.direction === 'asc' ? result : -result;
        })
        : filteredData;

    const handleDownloadTemplate = () => {
        const templateData = [
            {
                '건물':'예시 건물명',
                '강의실명':'예시 강의실명',
                '수용인원':'예시 수용인원',
                '사용 여부' : '가능 or 불가',
                '시설 제원': '시설명1, 시설명2 (쉼표로 구분)'
            }
        ];

        const worksheet = XLSX.utils.json_to_sheet(templateData);
        worksheet['!cols'] = [{ wch: 15 }, { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 36 }];
        const workbook = XLSX.utils.book_new();
        XLSX.utils.book_append_sheet(workbook, worksheet, '강의실등록양식');
        XLSX.writeFile(workbook, '강의실_등록_기본_양식.xlsx');
    };

    const handleSubmit = async (e) => {
    e.preventDefault();
    const capacity = Number(form.capacity);
    if (!form.building.trim() || !form.room.trim()) return alert('건물명과 강의실명을 입력해주세요.');
    if (!Number.isInteger(capacity) || capacity < 0) return alert('수용인원은 0 이상의 정수여야 합니다.');

    try {
        await axios.post('/api/classrooms', {
            building: form.building.trim(),
            room: form.room.trim(),
            capacity,
            is_available: true,
        });
        const refreshed = await axios.get('/api/classrooms');
        setRoomList(refreshed.data);
        setForm({ building: '', room: '', capacity: '' });
        setPanelOpen(false);
    } catch (error) {
        alert(error.response?.status === 409
            ? '이미 등록된 강의실입니다.'
            : '등록 실패\n' + (error.response?.data?.message || error.message));
    }
};

    const openCreatePanel = () => {
        setPanelMode('create');
        setPanelOpen(true);
    };

    const loadClassroomFacilities = async (classroomId) => {
        setFacilitiesLoading(true);
        setFacilityError('');
        try {
            const [classroomFacilitiesRes, facilitiesRes] = await Promise.all([
                axios.get('/api/classroom-facilities', { params: { classroom_id: classroomId } }),
                axios.get('/api/facilities'),
            ]);
            setClassroomFacilities(classroomFacilitiesRes.data);
            setFacilityCatalog(facilitiesRes.data);
            return true;
        } catch (error) {
            setFacilityError(error.response?.data?.message || error.message || '시설 제원을 불러오지 못했습니다.');
            return false;
        } finally {
            setFacilitiesLoading(false);
        }
    };

    const openRoomDetails = (room) => {
        setSelectedRoom(room);
        setRoomEditForm({
            building: room.building || '',
            room: room.room || '',
            capacity: room.capacity ?? 0,
            is_available: Boolean(room.is_available),
        });
        setRoomEditing(false);
        setClassroomFacilities([]);
        setFacilityCatalog([]);
        setPanelMode('details');
        setDetailTab('info');
        setAddFacilityOpen(false);
        setFacilityMessage('');
        setPanelOpen(true);
        loadClassroomFacilities(room.id);
    };

    const saveRoomDetails = async (event) => {
        event.preventDefault();
        if (!selectedRoom || roomSaving) return;

        const building = roomEditForm.building.trim();
        const room = roomEditForm.room.trim();
        const capacity = Number(roomEditForm.capacity);
        if (!building || !room) {
            setFacilityError('건물명과 강의실명을 입력해주세요.');
            return;
        }
        if (!Number.isInteger(capacity) || capacity < 0) {
            setFacilityError('수용인원은 0 이상의 정수여야 합니다.');
            return;
        }

        setRoomSaving(true);
        setFacilityError('');
        setFacilityMessage('');
        const payload = { building, room, capacity, is_available: roomEditForm.is_available };
        try {
            const { data } = await axios.patch(`/api/classrooms/${selectedRoom.id}`, payload);
            const updatedRoom = { ...selectedRoom, ...payload, ...(data || {}) };
            setSelectedRoom(updatedRoom);
            setRoomList((current) => current.map((item) => item.id === updatedRoom.id ? updatedRoom : item));
            setRoomEditing(false);
            setFacilityMessage('강의실 정보를 수정했습니다.');
        } catch (error) {
            setFacilityError(error.response?.data?.detail || error.response?.data?.message || (error.response?.status === 409 ? '같은 건물에 동일한 강의실명이 이미 있습니다.' : error.message) || '강의실 정보를 수정하지 못했습니다.');
        } finally {
            setRoomSaving(false);
        }
    };

    const deleteRoom = async () => {
        if (!selectedRoom || roomDeleting) return;
        const roomLabel = `${selectedRoom.building || ''} ${selectedRoom.room || ''}`.trim();
        if (!window.confirm(`${roomLabel} 강의실을 삭제하시겠습니까?`)) return;

        setRoomDeleting(true);
        setFacilityError('');
        setFacilityMessage('');
        try {
            await axios.delete(`/api/classrooms/${selectedRoom.id}`);
            setRoomList((current) => current.filter((room) => room.id !== selectedRoom.id));
            setPanelOpen(false);
            setSelectedRoom(null);
        } catch (error) {
            setFacilityError(error.response?.data?.detail || error.response?.data?.message || error.message || '강의실을 삭제하지 못했습니다.');
        } finally {
            setRoomDeleting(false);
        }
    };

    const addClassroomFacility = async (event) => {
        event.preventDefault();
        if (!selectedRoom || !selectedFacilityId || addingFacility) return;

        setAddingFacility(true);
        setFacilityError('');
        setFacilityMessage('');
        try {
            await axios.post('/api/classroom-facilities', {
                classroom_id: selectedRoom.id,
                facility_id: Number(selectedFacilityId),
            });
            const refreshed = await loadClassroomFacilities(selectedRoom.id);
            if (!refreshed) return;
            setSelectedFacilityId('');
            setAddFacilityOpen(false);
            setFacilityMessage('강의실 제원을 추가했습니다.');
        } catch (error) {
            setFacilityError(error.response?.data?.message || (error.response?.status === 409 ? '이미 추가된 제원입니다.' : error.message) || '제원을 추가하지 못했습니다.');
        } finally {
            setAddingFacility(false);
        }
    };

    const facilityForLink = (link) => link.facility || facilityCatalog.find((facility) =>
        facility.id === (link.facility_id ?? link.facility?.id),
    );

    const removeClassroomFacility = async (link) => {
        const facility = facilityForLink(link);
        const facilityName = facility?.facility_name || link.facility_name || '시설';
        if (!link.id) {
            setFacilityError('시설 연결 ID를 찾을 수 없어 삭제할 수 없습니다.');
            return;
        }
        if (!window.confirm(`${facilityName} 제원을 이 강의실에서 삭제하시겠습니까?`)) return;

        setDeletingFacilityId(link.id);
        setFacilityError('');
        setFacilityMessage('');
        try {
            await axios.delete(`/api/classroom-facilities/${link.id}`);
            const refreshed = await loadClassroomFacilities(selectedRoom.id);
            if (refreshed) setFacilityMessage('강의실에서 시설 제원을 삭제했습니다.');
        } catch (error) {
            setFacilityError(error.response?.data?.detail || error.response?.data?.message || error.message || '시설 제원을 삭제하지 못했습니다.');
        } finally {
            setDeletingFacilityId(null);
        }
    };

    const linkedFacilityIds = new Set(classroomFacilities.map((link) =>
        String(link.facility?.id ?? link.facility_id),
    ));
    const availableFacilities = facilityCatalog.filter((facility) => !linkedFacilityIds.has(String(facility.id)));
    
    const handleBulkInsertClick = () => {
        if (fileInputRef.current) {
            fileInputRef.current.click();
        }
    };

        const handleFileChange = async (e) => {
        const input = e.target;
        const file = input.files[0];
        if (!file) return;

        input.disabled = true;

        try {
            const workbook = XLSX.read(await file.arrayBuffer(), {
                type: 'array',
            });
            const worksheet = workbook.Sheets[workbook.SheetNames[0]];

            if (!worksheet) {
                throw new Error('엑셀 파일에 시트가 없습니다.');
            }

            const rows = XLSX.utils.sheet_to_json(worksheet, {
                header: 1,
                defval: '',
                blankrows: true,
            });

            const header = (rows[0] || []).map((value) =>
                String(value).trim(),
            );
            const buildingColumn = header.indexOf('건물');
            const roomColumn = header.indexOf('강의실명');
            const capacityColumn = header.indexOf('수용인원');
            const statusColumn = header.indexOf('사용 여부');
            const facilitiesColumn = header.indexOf('시설 제원');

            if (
                buildingColumn === -1 ||
                roomColumn === -1 ||
                capacityColumn === -1
            ) {
                throw new Error(
                    '첫 행에 건물, 강의실명, 수용인원 열이 필요합니다.',
                );
            }

            for (const merge of worksheet['!merges'] || []) {
                if (
                    merge.s.c !== buildingColumn ||
                    merge.e.c !== buildingColumn
                ) {
                    continue;
                }

                const building = rows[merge.s.r]?.[buildingColumn] || '';

                for (let rowIndex = merge.s.r + 1; rowIndex <= merge.e.r; rowIndex++) {
                    if (rows[rowIndex]) {
                        rows[rowIndex][buildingColumn] = building;
                    }
                }
            }

            const facilityCatalogForImport = facilitiesColumn === -1
                ? []
                : (await axios.get('/api/facilities')).data;
            const facilitiesByName = new Map(
                facilityCatalogForImport.map((facility) => [facility.facility_name?.trim(), facility]),
            );

            const classrooms = [];
            const errors = [];
            const seen = new Set();

            for (let i = 1; i < rows.length; i++) {
                const row = rows[i];

                if (row.every((value) => String(value).trim() === '')) {
                    continue;
                }

                const building = String(row[buildingColumn] ?? '').trim();
                const room = String(row[roomColumn] ?? '').trim();
                const capacityText = String(row[capacityColumn] ?? '').trim();
                const status = statusColumn === -1
                    ? ''
                    : String(row[statusColumn] ?? '').trim();
                const facilityNames = facilitiesColumn === -1
                    ? []
                    : String(row[facilitiesColumn] ?? '')
                        .split(',')
                        .map((name) => name.trim())
                        .filter(Boolean);

                if (
                    building === '예시 건물명' &&
                    room === '예시 강의실명'
                ) {
                    continue;
                }

                if (
                    ['건물', '건물명'].includes(building) &&
                    ['강의실명', '호실'].includes(room)
                ) {
                    continue;
                }

                const rowNumber = i + 1;
                const capacity = Number(capacityText);

                if (!building) {
                    errors.push(rowNumber + '행: 건물명이 없습니다.');
                }

                if (!room) {
                    errors.push(rowNumber + '행: 강의실명이 없습니다.');
                }

                if (
                    capacityText === '' ||
                    !Number.isInteger(capacity) ||
                    capacity < 0 ||
                    capacity > 2147483647
                ) {
                    errors.push(
                        rowNumber + '행: 수용인원은 0 이상의 정수여야 합니다.',
                    );
                }

                const facilities = facilityNames.map((name) => facilitiesByName.get(name));
                const unknownFacilities = facilityNames.filter((name) => !facilitiesByName.has(name));
                if (unknownFacilities.length > 0) {
                    errors.push(rowNumber + '행: 등록되지 않은 시설 제원입니다: ' + unknownFacilities.join(', '));
                }

                const key = JSON.stringify([building, room]);

                if (seen.has(key)) {
                    errors.push(
                        rowNumber + '행: 파일 안에 같은 건물·강의실이 중복됩니다.',
                    );
                }
                seen.add(key);

                classrooms.push({
                    rowNumber,
                    data: {
                        building,
                        room,
                        capacity,
                        is_available: !status.includes('불가'),
                    },
                    facilities: facilities.filter(Boolean),
                });
            }

            if (errors.length > 0) {
                throw new Error(errors.join('\n'));
            }

            if (classrooms.length === 0) {
                throw new Error('등록할 강의실이 없습니다.');
            }

            const results = await Promise.allSettled(
                classrooms.map((classroom) =>
                    axios.post('/api/classrooms', classroom.data),
                ),
            );

            let successCount = 0;
            let duplicateCount = 0;
            const failures = [];

            const facilityAssociations = [];
            results.forEach((result, index) => {
                if (result.status === 'fulfilled') {
                    successCount += 1;
                    const classroomId = result.value.data?.id;
                    if (classroomId && classrooms[index].facilities.length > 0) {
                        classrooms[index].facilities.forEach((facility) => {
                            facilityAssociations.push({
                                rowNumber: classrooms[index].rowNumber,
                                request: axios.post('/api/classroom-facilities', {
                                    classroom_id: classroomId,
                                    facility_id: facility.id,
                                }),
                            });
                        });
                    } else if (!classroomId && classrooms[index].facilities.length > 0) {
                        failures.push(classrooms[index].rowNumber + '행: 강의실 ID를 받아오지 못해 시설 제원을 연결하지 못했습니다.');
                    }
                    return;
                }

                const error = result.reason;

                if (error.response?.status === 409) {
                    duplicateCount += 1;
                    return;
                }

                failures.push(
                    classrooms[index].rowNumber + '행: ' +
                    (error.response?.data?.message || error.message),
                );
            });

            const associationResults = await Promise.allSettled(facilityAssociations.map(({ request }) => request));
            associationResults.forEach((result, index) => {
                if (result.status === 'rejected') {
                    failures.push(
                        facilityAssociations[index].rowNumber + '행: 시설 제원 연결 실패 - ' +
                        (result.reason.response?.data?.message || result.reason.message),
                    );
                }
            });

            let refreshError = '';

            try {
                const refreshed = await axios.get('/api/classrooms');
                setRoomList(refreshed.data);
            } catch (error) {
                refreshError =
                    '\n목록 갱신에 실패했습니다. 새로고침해주세요.\n' +
                    (error.response?.data?.message || error.message);
            }

            let message =
                '등록 성공 ' + successCount + '건\n' +
                '이미 등록됨 ' + duplicateCount + '건\n' +
                '등록 실패 ' + failures.length + '건';

            if (failures.length > 0) {
                message += '\n\n' + failures.join('\n');
            }

            alert(message + refreshError);
        } catch (error) {
            console.error('Error processing Excel file:', error);
            alert(
                '엑셀 등록 실패\n' +
                (error.response?.data?.message || error.message),
            );
        } finally {
            input.value = '';
            input.disabled = false;
        }
    };


    if (loading)
      {
          return <div className="Container">로딩 중...</div>;
      } 

    return (
      <div className="Container">
        <input type="file" ref={fileInputRef} style={{ display: 'none' }} onChange={handleFileChange} accept=".xlsx, .xls" />
        <div className="Header">
          <div>
            <h1 className="page_title">강의실 관리</h1>
            <p className="page_subtitle">수업 배정에 필요한 학과 내 시설 리스트입니다.</p>
          </div>

          <div className="button_group">
            <button className="btn" onClick={handleDownloadTemplate}>
              <img src={downloadIcon} alt="다운로드 아이콘" className="btn_icon_img" />
              기본 양식 다운로드
            </button>
            <button className="btn" onClick={handleBulkInsertClick}>
              <span className="btn_icon">+</span>
              강의실 다중 등록
            </button>
            <button className="btn" onClick={openCreatePanel}>
              <span className="btn_icon">+</span>
              강의실 등록
            </button>
          </div>
        </div>

        <div className="search_container">
          <img src={searchIcon} alt="검색 아이콘" className="search_icon_img" />
          <input
            type="text"
            className="search_input"
            placeholder="검색어를 입력해주세요."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>

        <div className="table_container">
          <table className="classroom_table">
            <thead>
              <tr>
                <th style={{ width: '60px' }}>#</th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('building')}>
                    건물명 {sortConfig.key === 'building' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('room')}>
                    강의실 {sortConfig.key === 'room' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('capacity')}>
                    수용인원 {sortConfig.key === 'capacity' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
                <th style={{ cursor: 'pointer' }} onClick={() => handleSort('is_available')}>
                    사용 여부 {sortConfig.key === 'is_available' ? (sortConfig.direction === 'asc' ? '▲' : '▼') : '↕'}
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredData.length > 0 ? (
                sortedData.map((row, index) => (
                    <tr
                      key={row.id || index}
                      className="classroom_clickable_row"
                      tabIndex={0}
                      onClick={() => openRoomDetails(row)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          openRoomDetails(row);
                        }
                      }}
                    >
                      <td className="col_id">{String(index + 1).padStart(2, '0')}</td>
                      <td>{row.building || '-'}</td>
                      <td className="col_name">{row.room || '-'}</td>
                      <td>{row.capacity ?? 0}명</td>
                      <td>{row.is_available ? '가능' : '불가능'}</td>
                    </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="5" className="no_data">
                    검색 결과가 없습니다.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {panelOpen && <div className="panel_overlay" onClick={() => setPanelOpen(false)} />}
          <aside className={`side_panel ${panelOpen ? 'open' : ''}`}>
            <div className="panel_header">
              <h2>{panelMode === 'create' ? '강의실 등록' : `${selectedRoom?.building || ''} ${selectedRoom?.room || ''}`}</h2>
              <button type="button" className="panel_close" onClick={() => setPanelOpen(false)} aria-label="닫기">×</button>
            </div>
            {panelMode === 'create' ? (
              <form onSubmit={handleSubmit} className="panel_form">
                <label>건물명
                  <input value={form.building} onChange={(e) => setForm({ ...form, building: e.target.value })} />
                </label>
                <label>강의실명
                  <input value={form.room} onChange={(e) => setForm({ ...form, room: e.target.value })} />
                </label>
                <label>수용인원
                  <input type="number" min="0" value={form.capacity} onChange={(e) => setForm({ ...form, capacity: e.target.value })} />
                </label>
                <button type="submit" className="btn">등록</button>
              </form>
            ) : (
              <>
                <div className="classroom_detail_tabs" role="tablist" aria-label="강의실 상세 정보">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'info'}
                    className={detailTab === 'info' ? 'active' : ''}
                    onClick={() => setDetailTab('info')}
                  >강의실 정보</button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={detailTab === 'facilities'}
                    className={detailTab === 'facilities' ? 'active' : ''}
                    onClick={() => setDetailTab('facilities')}
                  >시설 제원 ({classroomFacilities.length})</button>
                </div>

                {detailTab === 'info' ? (
                  roomEditing ? (
                    <form className="panel_form classroom_edit_form" onSubmit={saveRoomDetails}>
                      {facilityError && <p className="classroom_facility_error" role="alert">{facilityError}</p>}
                      <label>건물명
                        <input value={roomEditForm.building} onChange={(event) => setRoomEditForm({ ...roomEditForm, building: event.target.value })} />
                      </label>
                      <label>강의실명
                        <input value={roomEditForm.room} onChange={(event) => setRoomEditForm({ ...roomEditForm, room: event.target.value })} />
                      </label>
                      <label>수용인원
                        <input type="number" min="0" step="1" value={roomEditForm.capacity} onChange={(event) => setRoomEditForm({ ...roomEditForm, capacity: event.target.value })} />
                      </label>
                      <label>사용 여부
                        <select
                          value={roomEditForm.is_available ? 'true' : 'false'}
                          onChange={(event) => setRoomEditForm({ ...roomEditForm, is_available: event.target.value === 'true' })}
                        >
                          <option value="true">가능</option>
                          <option value="false">불가능</option>
                        </select>
                      </label>
                      <div className="classroom_edit_actions">
                        <button type="button" className="classroom_add_facility_btn" onClick={() => {
                          setRoomEditing(false);
                          setFacilityError('');
                        }} disabled={roomSaving}>취소</button>
                        <button type="submit" className="btn" disabled={roomSaving}>{roomSaving ? '저장 중…' : '저장'}</button>
                      </div>
                    </form>
                  ) : (
                    <>
                      <div className="classroom_info_header">
                        {facilityMessage && <p className="classroom_facility_message" role="status">{facilityMessage}</p>}
                        {facilityError && <p className="classroom_facility_error" role="alert">{facilityError}</p>}
                        <button type="button" className="classroom_delete_room_btn" onClick={deleteRoom} disabled={roomDeleting}>
                          {roomDeleting ? '삭제 중…' : '강의실 삭제'}
                        </button>
                        <button type="button" className="classroom_add_facility_btn" onClick={() => {
                          setRoomEditForm({
                            building: selectedRoom?.building || '',
                            room: selectedRoom?.room || '',
                            capacity: selectedRoom?.capacity ?? 0,
                            is_available: Boolean(selectedRoom?.is_available),
                          });
                          setFacilityError('');
                          setFacilityMessage('');
                          setRoomEditing(true);
                        }} disabled={roomDeleting}>정보 수정</button>
                      </div>
                      <dl className="classroom_detail_info">
                        <div><dt>건물명</dt><dd>{selectedRoom?.building || '-'}</dd></div>
                        <div><dt>강의실명</dt><dd>{selectedRoom?.room || '-'}</dd></div>
                        <div><dt>수용인원</dt><dd>{selectedRoom?.capacity ?? 0}명</dd></div>
                        <div><dt>사용 여부</dt><dd>{selectedRoom?.is_available ? '가능' : '불가능'}</dd></div>
                      </dl>
                    </>
                  )
                ) : (
                  <section className="classroom_facilities_section">
                    <div className="classroom_facilities_header">
                      <h3>보유 시설 제원</h3>
                      <button type="button" className="classroom_add_facility_btn" onClick={() => {
                        setAddFacilityOpen((open) => !open);
                        setFacilityError('');
                        setFacilityMessage('');
                      }}>
                        + 제원 추가
                      </button>
                    </div>
                    {facilityMessage && <p className="classroom_facility_message" role="status">{facilityMessage}</p>}
                    {facilityError && <p className="classroom_facility_error" role="alert">{facilityError}</p>}
                    {addFacilityOpen && (
                      <form className="classroom_add_facility_form" onSubmit={addClassroomFacility}>
                        <label htmlFor="classroom-facility-select">추가할 시설</label>
                        <select
                          id="classroom-facility-select"
                          value={selectedFacilityId}
                          onChange={(event) => setSelectedFacilityId(event.target.value)}
                          disabled={addingFacility || facilitiesLoading}
                          required
                        >
                          <option value="">시설을 선택하세요</option>
                          {availableFacilities.map((facility) => (
                            <option key={facility.id} value={facility.id}>{facility.facility_name}</option>
                          ))}
                        </select>
                        <button type="submit" className="btn" disabled={addingFacility || facilitiesLoading || availableFacilities.length === 0}>
                          {addingFacility ? '추가 중…' : '추가'}
                        </button>
                        {availableFacilities.length === 0 && !facilitiesLoading && <p>추가할 수 있는 시설이 없습니다.</p>}
                      </form>
                    )}
                    {facilitiesLoading ? (
                      <p className="classroom_facility_empty">시설 제원을 불러오는 중입니다.</p>
                    ) : classroomFacilities.length === 0 ? (
                      <p className="classroom_facility_empty">등록된 시설 제원이 없습니다.</p>
                    ) : (
                      <ul className="classroom_facility_list">
                        {classroomFacilities.map((link) => {
                          const facility = facilityForLink(link);
                          return (
                            <li key={link.id ?? facility?.id}>
                              <div className="classroom_facility_item_content">
                                <strong>{facility?.facility_name || link.facility_name || '시설'}</strong>
                                <span>{facility?.facility_description || link.facility_description || '설명 없음'}</span>
                              </div>
                              <button
                                type="button"
                                className="classroom_remove_facility_btn"
                                onClick={() => removeClassroomFacility(link)}
                                disabled={deletingFacilityId === link.id}
                              >
                                {deletingFacilityId === link.id ? '삭제 중…' : '삭제'}
                              </button>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                )}
              </>
            )}
          </aside>
      </div>
    );
  }
