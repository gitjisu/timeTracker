import {
  SafeAreaProvider,
  SafeAreaView,
  useSafeAreaInsets,
} from 'react-native-safe-area-context';
import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  Button,
  TouchableOpacity,
  Pressable,
  TextInput,
  Alert,
  Image,
  Modal,
} from 'react-native';
import { Calendar } from 'react-native-calendars';
import AsyncStorage from '@react-native-async-storage/async-storage';

const today = new Date().toISOString().split('T')[0];

type WorkLog = {
  checkIn?: string;
  checkOut?: string;
};

const App = () => {
  return (
    <SafeAreaProvider>
      <AppInner />
    </SafeAreaProvider>
  );
};

const AppInner = () => {
  const [selectedDate, setSelectedDate] = useState(today);

  const [logs, setLogs] = useState<Record<string, WorkLog>>({});

  const insets = useSafeAreaInsets();

  /** ---------- utils ---------- */

  const getTime = () =>
    new Date().toLocaleTimeString('ko-KR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

  const calculateWorkTime = (checkIn?: string, checkOut?: string) => {
    if (!checkIn || !checkOut) return null;

    const [inH, inM] = checkIn.split(':').map(Number);
    const [outH, outM] = checkOut.split(':').map(Number);

    if (
      Number.isNaN(inH) ||
      Number.isNaN(inM) ||
      Number.isNaN(outH) ||
      Number.isNaN(outM)
    )
      return null;

    const diff = outH * 60 + outM - (inH * 60 + inM);
    if (diff <= 0) return null;

    return `${Math.floor(diff / 60)}시간 ${diff % 60}분`;
  };

  /** ---------- storage ---------- */

  useEffect(() => {
    (async () => {
      const stored = await AsyncStorage.getItem('workLogs');
      if (stored) setLogs(JSON.parse(stored));
    })();
  }, []);

  const saveLogs = async (next: Record<string, WorkLog>) => {
    setLogs(next);
    await AsyncStorage.setItem('workLogs', JSON.stringify(next));
  };

  /** ---------- actions ---------- */

  const onCheckIn = () => {
    saveLogs({
      ...logs,
      [today]: {
        ...logs[today],
        checkIn: getTime(),
      },
    });
  };

  const onCheckOut = () => {
    saveLogs({
      ...logs,
      [today]: {
        ...logs[today],
        checkOut: getTime(),
      },
    });
  };

  const clearAllLogs = async () => {
    await AsyncStorage.removeItem('workLogs');
    setLogs({});
  };

  /** ---------- calendar marks (dot only) ---------- */

  const markedDates = Object.keys(logs).reduce((acc, date) => {
    acc[date] = {
      marked: true,
      dotColor: logs[date].checkOut ? 'green' : 'orange',
    };
    return acc;
  }, {} as any);

  /** ---------- render ---------- */

  const todayLog = logs[today];

  const isCheckedIn = !!todayLog?.checkIn;
  const isCheckedOut = !!todayLog?.checkOut;

  // 이번주 총 근무시간 계산 (월~일)
  const calcWeekWorkTime = () => {
    const baseDate = new Date(selectedDate);

    // 이번 주 일요일 구하기
    const day = baseDate.getDay(); // 0=일
    const sunday = new Date(baseDate);
    sunday.setDate(baseDate.getDate() - day);

    let totalMinutes = 0;

    // 일 ~ 토 (7일)
    for (let i = 0; i < 7; i++) {
      const d = new Date(sunday);
      d.setDate(sunday.getDate() + i);

      const key = d.toISOString().split('T')[0];
      const log = logs[key];

      if (!log?.checkIn) continue;

      const [inH, inM] = log.checkIn.split(':').map(Number);
      if (Number.isNaN(inH) || Number.isNaN(inM)) continue;

      let outMinutes: number;

      // ✅ 퇴근했으면 퇴근시간
      if (log.checkOut) {
        const [outH, outM] = log.checkOut.split(':').map(Number);
        if (Number.isNaN(outH) || Number.isNaN(outM)) continue;
        outMinutes = outH * 60 + outM;
      }
      // ✅ 오늘 + 근무중이면 현재시간
      else if (key === today) {
        const now = new Date();
        outMinutes = now.getHours() * 60 + now.getMinutes();
      }
      // ❌ 과거인데 퇴근 없음 → 무시
      else {
        continue;
      }

      const inMinutes = inH * 60 + inM;
      const diff = outMinutes - inMinutes;

      if (diff > 0) totalMinutes += diff;
    }

    if (totalMinutes === 0) return '0시간 0분';

    return `${Math.floor(totalMinutes / 60)}시간 ${totalMinutes % 60}분`;
  };

  const [checkInTimeEditModalVisible, setCheckInTimeEditModalVisible] =
    useState(false);
  const [checkOutTimeEditModalVisible, setCheckOutTimeEditModalVisible] =
    useState(false);

  const seedPastLogs = async () => {
    const nextLogs: Record<string, WorkLog> = { ...logs };

    const todayDate = new Date(today);

    // 이번 주 시작(월요일)
    const day = todayDate.getDay();
    const diffToMonday = day === 0 ? -6 : 1 - day;

    const thisWeekMonday = new Date(todayDate);
    thisWeekMonday.setDate(todayDate.getDate() + diffToMonday);

    // 기준: 지난주 일요일
    const base = new Date(thisWeekMonday);
    base.setDate(thisWeekMonday.getDate() - 1);

    // 지난 3주 (이번 주 ❌)
    for (let week = 0; week < 3; week++) {
      for (let day = 1; day <= 5; day++) {
        const d = new Date(base);
        d.setDate(base.getDate() - (week * 7 + (5 - day)));

        const key = d.toISOString().split('T')[0];

        if (nextLogs[key]) continue;

        nextLogs[key] = {
          checkIn: '09:00',
          checkOut: '18:00',
        };
      }
    }

    setLogs(nextLogs);
    await AsyncStorage.setItem('workLogs', JSON.stringify(nextLogs));
  };

  const [editHour, setEditHour] = useState('09');
  const [editMinute, setEditMinute] = useState('00');

  const [editOutHour, setEditOutHour] = useState('09');
  const [editOutMinute, setEditOutMinute] = useState('00');

  const calculateWorkingTimeNow = (checkIn?: string) => {
    if (!checkIn) return null;

    const [inH, inM] = checkIn.split(':').map(Number);
    if (Number.isNaN(inH) || Number.isNaN(inM)) return null;

    const now = new Date();
    const nowMinutes = now.getHours() * 60 + now.getMinutes();
    const inMinutes = inH * 60 + inM;

    const diff = nowMinutes - inMinutes;
    if (diff <= 0) return null;

    return `${Math.floor(diff / 60)}시간 ${diff % 60}분`;
  };

  return (
    <SafeAreaView
      style={{ flex: 1, backgroundColor: '#ffffff' }}
      edges={['top', 'left', 'right']}
    >
      <View
        style={{
          padding: 16,
          backgroundColor: '#fff',
          alignItems: 'flex-end',
        }}
      >
        <Pressable
          onPress={() => {
            Alert.alert(
              '정말 삭제할까요?',
              '근무 기록 전체가 삭제됩니다.\n이 작업은 되돌릴 수 없습니다.',
              [
                { text: '아니요', style: 'cancel' },
                {
                  text: '네, 삭제',
                  style: 'destructive',
                  onPress: clearAllLogs,
                },
              ],
            );
          }}
        >
          <Text>🗑️</Text>
        </Pressable>
      </View>
      <Calendar
        /** ⭐ 강제 리렌더 (logs 바뀌면 셀 다시 그림) */
        current={selectedDate}
        markedDates={{
          ...markedDates,
          [selectedDate]: {
            ...(markedDates[selectedDate] ?? {}),
            selected: true,
            selectedColor: '#D6E8FF',
          },
        }}
        dayComponent={({ date, state }) => {
          if (!date) return null;

          const log = logs[date.dateString];
          const workTime = calculateWorkTime(log?.checkIn, log?.checkOut);

          const isSelected = date.dateString === selectedDate;
          const isToday = date.dateString === today;

          return (
            <TouchableOpacity
              onPress={() => setSelectedDate(date.dateString)}
              disabled={state === 'disabled'}
              style={{
                height: 56, // ⭐ 중요: 셀 높이
                justifyContent: 'center',
                alignItems: 'center',
                backgroundColor: isSelected
                  ? '#D6E8FF'
                  : isToday
                  ? '#EAF4FF'
                  : 'transparent',
                borderRadius: 100,
                // borderWidth: 1,
                width: 56,
              }}
            >
              <Text
                style={{
                  fontSize: 14,
                  color:
                    state === 'disabled' ? '#ccc' : isSelected ? '' : '#000',
                  fontWeight: isSelected ? '700' : '400',
                }}
              >
                {date.day}
              </Text>
              <Text
                style={{
                  fontSize: 12,
                  // borderWidth: 1,

                  color: '#a0a0a0ff',
                  marginTop: 2,

                  width: 50,
                  textAlign: 'center',
                }}
              >
                {workTime}
              </Text>
            </TouchableOpacity>
          );
        }}
      />

      <View
        style={{
          backgroundColor: '#F2F5F6',
          flex: 1,
        }}
      >
        <View
          style={{
            borderTopEndRadius: 56,
            borderTopStartRadius: 56,
            marginTop: 12,
            paddingHorizontal: 16,
            paddingTop: 32,
            backgroundColor: '#ffffff',
            flexDirection: 'row',
            justifyContent: 'center',
            alignItems: 'flex-start',
          }}
        >
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              marginRight: 32,
            }}
          >
            <Text
              style={{
                fontSize: 12,
                marginRight: 4,
                color: '#31353D',
              }}
            >
              출근
            </Text>
            <Text
              onPress={() => {
                // 시간 수정
                setCheckInTimeEditModalVisible(true);
              }}
              style={{
                fontSize: 24,
                color: logs[selectedDate]?.checkIn ? '#31353D' : '#c5c5c5ff',
              }}
            >
              {logs[selectedDate]?.checkIn ?? '00:00'}
            </Text>
          </View>
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
            }}
          >
            <Text
              style={{
                fontSize: 12,
                marginRight: 4,
                color: '#31353D',
              }}
            >
              퇴근
            </Text>
            <Text
              onPress={() => {
                setCheckOutTimeEditModalVisible(true);
              }}
              style={{
                fontSize: 24,
                color: logs[selectedDate]?.checkOut ? '#31353D' : '#c5c5c5ff',
              }}
            >
              {logs[selectedDate]?.checkOut ?? '00:00'}
            </Text>
          </View>
        </View>

        <View
          style={{
            backgroundColor: '#ffffff',
            justifyContent: 'center',
            alignItems: 'center',
            flex: 1,
            // borderWidth: 10,
            paddingBottom: 100,
          }}
        >
          {logs[selectedDate]?.checkIn &&
            (logs[selectedDate]?.checkOut ? (
              <>
                {selectedDate === today ? (
                  <>
                    <Image
                      style={{ width: 100, height: 100 }}
                      source={require('./clap.png')}
                    />
                    <Text style={{ fontSize: 16, fontWeight: 'bold' }}>
                      {calculateWorkTime(
                        logs[selectedDate].checkIn,
                        logs[selectedDate].checkOut,
                      )}
                      근무 고생하셨습니다!
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        color: '#a4a4a4ff',
                        marginTop: 6,
                      }}
                    >
                      이번주 총 {calcWeekWorkTime()}근무 하셨어요
                    </Text>
                  </>
                ) : (
                  <>
                    <Text style={{ fontSize: 16, fontWeight: 'bold' }}>
                      {calculateWorkTime(
                        logs[selectedDate].checkIn,
                        logs[selectedDate].checkOut,
                      )}
                      근무
                    </Text>
                    <Text
                      style={{
                        fontSize: 12,
                        color: '#a4a4a4ff',
                        marginTop: 6,
                      }}
                    >
                      이번주 총 {calcWeekWorkTime()}근무 하셨어요
                    </Text>
                  </>
                )}
              </>
            ) : (
              <>
                <Image
                  style={{
                    width: 100,
                    height: 100,
                    opacity: 0,
                  }}
                  source={require('./clap.png')}
                />
                <Text
                  style={{
                    fontSize: 16,
                    fontWeight: 'bold',
                  }}
                >
                  현재 {calculateWorkingTimeNow(logs[selectedDate].checkIn)}{' '}
                  근무중
                </Text>
                <Text
                  style={{
                    fontSize: 12,
                    color: '#a4a4a4ff',
                    marginTop: 6,
                  }}
                >
                  이번주 총 {calcWeekWorkTime()}근무 하셨어요
                </Text>
              </>
            ))}
        </View>
      </View>

      {/* 날짜가 오늘이고 퇴근이 없을때만 */}
      {selectedDate == today && (
        <View
          style={{
            justifyContent: 'flex-end',
          }}
        >
          {!isCheckedOut && (
            <Pressable
              onPress={isCheckedIn ? onCheckOut : onCheckIn}
              style={{
                paddingTop: 24,
                paddingBottom: 24 + insets.bottom,
                backgroundColor: '#0175F9',
                justifyContent: 'center',
                alignItems: 'center',
              }}
            >
              <Text
                style={{
                  fontSize: 16,
                  color: '#ffffff',
                  fontWeight: '600',
                }}
              >
                {isCheckedIn ? '퇴근' : '출근'}
              </Text>
            </Pressable>
          )}
        </View>
      )}

      <Modal
        visible={checkInTimeEditModalVisible}
        transparent
        animationType="fade"
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.4)',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <View
            style={{
              width: '80%',
              borderRadius: 16,
              padding: 20,
              backgroundColor: '#fff',
            }}
          >
            {/* 타이틀 */}
            <Text
              style={{
                fontSize: 16,
                fontWeight: '600',
                marginBottom: 16,
                textAlign: 'center',
              }}
            >
              출근시간 수정
            </Text>

            {/* 시간 입력 */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'center',
                marginBottom: 24,
              }}
            >
              <TextInput
                value={editHour}
                onChangeText={setEditHour}
                keyboardType="number-pad"
                maxLength={2}
                style={{
                  width: 48,
                  height: 40,
                  borderBottomWidth: 1,
                  textAlign: 'center',
                  fontSize: 18,
                }}
              />
              <Text style={{ fontSize: 18, marginHorizontal: 8 }}>:</Text>
              <TextInput
                value={editMinute}
                onChangeText={setEditMinute}
                keyboardType="number-pad"
                maxLength={2}
                style={{
                  width: 48,
                  height: 40,
                  borderBottomWidth: 1,
                  textAlign: 'center',
                  fontSize: 18,
                }}
              />
            </View>

            {/* 버튼 */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
              }}
            >
              <Pressable
                onPress={() => setCheckInTimeEditModalVisible(false)}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  marginRight: 8,
                  borderRadius: 8,
                  backgroundColor: '#eee',
                  alignItems: 'center',
                }}
              >
                <Text>취소</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  const time = `${editHour.padStart(
                    2,
                    '0',
                  )}:${editMinute.padStart(2, '0')}`;

                  saveLogs({
                    ...logs,
                    [selectedDate]: {
                      ...logs[selectedDate],
                      checkIn: time,
                    },
                  });

                  setCheckInTimeEditModalVisible(false);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  marginLeft: 8,
                  borderRadius: 8,
                  backgroundColor: '#0175F9',
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: '#fff', fontWeight: '600' }}>저장</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={checkOutTimeEditModalVisible}
        transparent
        animationType="fade"
      >
        <View
          style={{
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.4)',
            justifyContent: 'center',
            alignItems: 'center',
          }}
        >
          <View
            style={{
              width: '80%',
              borderRadius: 16,
              padding: 20,
              backgroundColor: '#fff',
            }}
          >
            {/* 타이틀 */}
            <Text
              style={{
                fontSize: 16,
                fontWeight: '600',
                marginBottom: 16,
                textAlign: 'center',
              }}
            >
              퇴근시간 수정
            </Text>

            {/* 시간 입력 */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'center',
                alignItems: 'center',
                marginBottom: 24,
              }}
            >
              <TextInput
                value={editOutHour}
                onChangeText={setEditOutHour}
                keyboardType="number-pad"
                maxLength={2}
                style={{
                  width: 48,
                  height: 40,
                  borderBottomWidth: 1,
                  textAlign: 'center',
                  fontSize: 18,
                }}
              />
              <Text style={{ fontSize: 18, marginHorizontal: 8 }}>:</Text>
              <TextInput
                value={editOutMinute}
                onChangeText={setEditOutMinute}
                keyboardType="number-pad"
                maxLength={2}
                style={{
                  width: 48,
                  height: 40,
                  borderBottomWidth: 1,
                  textAlign: 'center',
                  fontSize: 18,
                }}
              />
            </View>

            {/* 버튼 */}
            <View
              style={{
                flexDirection: 'row',
                justifyContent: 'space-between',
              }}
            >
              <Pressable
                onPress={() => setCheckOutTimeEditModalVisible(false)}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  marginRight: 8,
                  borderRadius: 8,
                  backgroundColor: '#eee',
                  alignItems: 'center',
                }}
              >
                <Text>취소</Text>
              </Pressable>

              <Pressable
                onPress={() => {
                  const time = `${editOutHour.padStart(
                    2,
                    '0',
                  )}:${editOutMinute.padStart(2, '0')}`;

                  saveLogs({
                    ...logs,
                    [selectedDate]: {
                      ...logs[selectedDate],
                      checkOut: time,
                    },
                  });

                  setCheckOutTimeEditModalVisible(false);
                }}
                style={{
                  flex: 1,
                  paddingVertical: 12,
                  marginLeft: 8,
                  borderRadius: 8,
                  backgroundColor: '#0175F9',
                  alignItems: 'center',
                }}
              >
                <Text style={{ color: '#fff', fontWeight: '600' }}>저장</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

export default App;
