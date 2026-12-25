import { BrowserRouter, Navigate, Route, Routes } from "react-router"

import { AppLayout } from "@/components/app-layout"
import { TooltipProvider } from "@/components/ui/tooltip"
import {
  AttendanceOfficePage,
  EditShiftPage,
  NewShiftPage,
  ShiftTimesPage,
} from "@/pages/attendance-setting-forms"
import { AttendanceSettingsPage } from "@/pages/attendance-settings"
import { ShiftPage } from "@/pages/shift"
import { AttendancePage, EmployeeAttendancePage } from "@/pages/attendance"
import { AttendanceTeamPage } from "@/pages/attendance-team"
import { CorrectTeamPage } from "@/pages/correct-team"
import { AttendanceReportPage } from "@/pages/attendance-report"
import { ActivityPage } from "@/pages/activity"
import {
  EditTaskPage,
  MoveChecklistPage,
  NewChecklistPage,
  NewTaskPage,
} from "@/pages/checklist-forms"
import { ChecklistPage } from "@/pages/checklist"
import { ChecklistsPage } from "@/pages/checklists"
import { CorrectLeavePage } from "@/pages/correct-leave"
import { CustomFieldPage } from "@/pages/custom-field"
import { EditRecordPage } from "@/pages/edit-record"
import { EmployeePage } from "@/pages/employee"
import { EmployeesPage } from "@/pages/employees"
import { EquipmentPage } from "@/pages/equipment"
import {
  EquipmentFormPage,
  GiveEquipmentPage,
  ReturnEquipmentPage,
} from "@/pages/equipment-forms"
import { EquipmentListPage } from "@/pages/equipment-list"
import { ExportEmployeesPage } from "@/pages/export-employees"
import { HomePage } from "@/pages/home"
import { ImportEmployeesPage } from "@/pages/import-employees"
import {
  HolidayPage,
  LeaveTypePage,
  WorkingWeekPage,
} from "@/pages/leave-setting-forms"
import { LeaveBalancesPage } from "@/pages/leave-balances"
import { LeaveCalendarPage } from "@/pages/leave-calendar"
import { EmployeeLeavePage, LeavePage } from "@/pages/leave"
import { ImportPunchesPage } from "@/pages/import-punches"
import { LetterPage } from "@/pages/letter"
import { LetterTemplatePage } from "@/pages/letter-template"
import { LetterTemplatesPage } from "@/pages/letter-templates"
import { MatchNumberPage } from "@/pages/match-number"
import { ImportBalancesPage } from "@/pages/import-balances"
import { LeaveSettingsPage } from "@/pages/leave-settings"
import { NewLetterPage } from "@/pages/new-letter"
import { NewEmployeePage } from "@/pages/new-employee"
import {
  EnterCorrectionPage,
  RequestCorrectionPage,
} from "@/pages/request-correction"
import { EnterLeavePage, RequestLeavePage } from "@/pages/request-leave"
import { RequestPage } from "@/pages/request"
import { RequestsPage } from "@/pages/requests"
import { SettingsPage } from "@/pages/settings"
import { SetPasswordPage } from "@/pages/set-password"
import { SignInPage } from "@/pages/sign-in"
import { TaskPage } from "@/pages/task"
import { UsagePage } from "@/pages/usage"
import { UserPage } from "@/pages/user"
import { UsersPage } from "@/pages/users"
import { UsualTaskPage } from "@/pages/usual-task"
import { UsualTasksPage } from "@/pages/usual-tasks"

export function App() {
  return (
    <TooltipProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/set-password" element={<SetPasswordPage />} />
          <Route element={<AppLayout />}>
            <Route index element={<HomePage />} />
            <Route path="/employees" element={<EmployeesPage />} />
            <Route path="/leave" element={<LeavePage />} />
            <Route path="/leave/calendar" element={<LeaveCalendarPage />} />
            <Route path="/leave/balances" element={<LeaveBalancesPage />} />
            <Route path="/leave/new" element={<RequestLeavePage />} />
            <Route path="/attendance" element={<AttendancePage />} />
            <Route
              path="/attendance/change"
              element={<RequestCorrectionPage />}
            />
            <Route
              path="/attendance/report"
              element={<AttendanceReportPage />}
            />
            <Route path="/attendance/team" element={<AttendanceTeamPage />} />
            <Route
              path="/attendance/team/correct"
              element={<CorrectTeamPage />}
            />
            <Route
              path="/employees/:code/attendance"
              element={<EmployeeAttendancePage />}
            />
            <Route
              path="/employees/:code/attendance/change"
              element={<EnterCorrectionPage />}
            />
            <Route
              path="/employees/:code/leave/new"
              element={<EnterLeavePage />}
            />
            <Route path="/checklists" element={<ChecklistsPage />} />
            <Route path="/checklists/new" element={<NewChecklistPage />} />
            <Route path="/checklists/:id" element={<ChecklistPage />} />
            <Route
              path="/checklists/:id/date"
              element={<MoveChecklistPage />}
            />
            <Route path="/checklists/:id/tasks/new" element={<NewTaskPage />} />
            <Route path="/equipment" element={<EquipmentListPage />} />
            <Route path="/equipment/new" element={<EquipmentFormPage />} />
            <Route path="/equipment/:id" element={<EquipmentPage />} />
            <Route path="/equipment/:id/edit" element={<EquipmentFormPage />} />
            <Route path="/equipment/:id/give" element={<GiveEquipmentPage />} />
            <Route
              path="/equipment/:id/return"
              element={<ReturnEquipmentPage />}
            />
            <Route path="/tasks/:id" element={<TaskPage />} />
            <Route path="/tasks/:id/edit" element={<EditTaskPage />} />
            <Route path="/requests" element={<RequestsPage />} />
            <Route path="/requests/:id" element={<RequestPage />} />
            <Route path="/users" element={<UsersPage />} />
            <Route path="/users/:id" element={<UserPage />} />
            <Route path="/usage" element={<UsagePage />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/settings/leave" element={<LeaveSettingsPage />} />
            <Route
              path="/settings/leave/types/new"
              element={<LeaveTypePage />}
            />
            <Route
              path="/settings/leave/types/:id"
              element={<LeaveTypePage />}
            />
            <Route
              path="/settings/leave/holidays/new"
              element={<HolidayPage />}
            />
            <Route
              path="/settings/leave/balances"
              element={<ImportBalancesPage />}
            />
            <Route path="/settings/leave/week" element={<WorkingWeekPage />} />
            <Route
              path="/settings/attendance"
              element={<AttendanceSettingsPage />}
            />
            <Route
              path="/settings/attendance/office"
              element={<AttendanceOfficePage />}
            />
            <Route
              path="/settings/attendance/shifts/new"
              element={<NewShiftPage />}
            />
            <Route
              path="/settings/attendance/shifts/:id"
              element={<ShiftPage />}
            />
            <Route
              path="/settings/attendance/shifts/:id/edit"
              element={<EditShiftPage />}
            />
            <Route
              path="/settings/attendance/shifts/:id/times"
              element={<ShiftTimesPage />}
            />
            <Route
              path="/settings/attendance/punches"
              element={<ImportPunchesPage />}
            />
            <Route
              path="/settings/attendance/numbers/:number"
              element={<MatchNumberPage />}
            />
            <Route path="/settings/checklists" element={<UsualTasksPage />} />
            <Route
              path="/settings/checklists/new/:kind"
              element={<UsualTaskPage />}
            />
            <Route
              path="/settings/checklists/:id"
              element={<UsualTaskPage />}
            />
            <Route path="/settings/letters" element={<LetterTemplatesPage />} />
            <Route
              path="/settings/letters/new"
              element={<LetterTemplatePage />}
            />
            <Route
              path="/settings/letters/:id"
              element={<LetterTemplatePage />}
            />
            <Route path="/letters/:id" element={<LetterPage />} />
            <Route
              path="/employees/:code/letters/new"
              element={<NewLetterPage />}
            />
            <Route path="/settings/fields/new" element={<CustomFieldPage />} />
            <Route path="/settings/fields/:id" element={<CustomFieldPage />} />
            <Route path="/employees/new" element={<NewEmployeePage />} />
            <Route path="/employees/export" element={<ExportEmployeesPage />} />
            <Route path="/employees/import" element={<ImportEmployeesPage />} />
            <Route path="/employees/:code" element={<EmployeePage />} />
            <Route
              path="/employees/:code/leave"
              element={<EmployeeLeavePage />}
            />
            <Route
              path="/employees/:code/leave/correct"
              element={<CorrectLeavePage />}
            />
            <Route
              path="/employees/:code/edit/:form"
              element={<EditRecordPage />}
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </TooltipProvider>
  )
}

export default App
