import type { ReactNode } from "react"
import { BrowserRouter, Navigate, Outlet, Route } from "react-router"

import { AppLayout } from "@/components/app-layout"
import { PageRoutes } from "@/components/page-routes"
import { TooltipProvider } from "@/components/ui/tooltip"
import {
  AttendanceOfficePage,
  EditShiftPage,
  NewShiftPage,
  ShiftTimesPage,
} from "@/pages/attendance-setting-forms"
import { DevicePage, ReplaceDevicePage } from "@/pages/attendance-device"
import { AttendanceSettingsPage } from "@/pages/attendance-settings"
import { ShiftPage } from "@/pages/shift"
import { AttendancePage, EmployeeAttendancePage } from "@/pages/attendance"
import { AttendanceTeamPage } from "@/pages/attendance-team"
import { CorrectTeamPage } from "@/pages/correct-team"
import { AttendanceReportPage } from "@/pages/attendance-report"
import { ActivityPage } from "@/pages/activity"
import { CorrectLeavePage } from "@/pages/correct-leave"
import { CustomFieldPage } from "@/pages/custom-field"
import { EditBackgroundPage, EditRecordPage } from "@/pages/edit-record"
import { DocumentPage } from "@/pages/document"
import { EmployeePage } from "@/pages/employee"
import { EmployeesPage } from "@/pages/employees"
import { EquipmentPage } from "@/pages/equipment"
import {
  EquipmentFormPage,
  GiveEquipmentPage,
  RepairPage,
  ReturnEquipmentPage,
} from "@/pages/equipment-forms"
import { EquipmentListPage } from "@/pages/equipment-list"
import { ExportEmployeesPage } from "@/pages/export-employees"
import { HomePage } from "@/pages/home"
import { HomeListPage } from "@/pages/home-list"
import { ImportEmployeesPage } from "@/pages/import-employees"
import {
  HolidayPage,
  LeaveTypePage,
  WorkingWeekPage,
} from "@/pages/leave-setting-forms"
import {
  MemoCopiesPage,
  PublishMemoPage,
  ReplaceApproverPage,
  ReturnMemoPage,
  SignMemoPage,
} from "@/pages/memo-forms"
import { MemoPage } from "@/pages/memo"
import { MemosPage } from "@/pages/memos"
import {
  EditMemoTemplatePage,
  NewTemplateFromMemo,
  NewMemoTemplatePage,
} from "@/pages/prepare-template"
import { NewMemoPage, PrepareMemoPage } from "@/pages/prepare-memo"
import { StartMemoPage } from "@/pages/start-memo"
import { MemoTemplatesPage } from "@/pages/memo-templates"
import { TeamLeavePage } from "@/pages/team-leave"
import { LeaveCalendarPage } from "@/pages/leave-calendar"
import { EmployeeLeavePage, LeavePage } from "@/pages/leave"
import { ImportEquipmentPage } from "@/pages/import-equipment"
import { ImportHolidaysPage } from "@/pages/import-holidays"
import { ImportPunchesPage } from "@/pages/import-punches"
import { LetterPage } from "@/pages/letter"
import { LetterTemplatePage } from "@/pages/letter-template"
import { LetterTemplatesPage } from "@/pages/letter-templates"
import { MatchNumberPage } from "@/pages/match-number"
import { ImportBalancesPage } from "@/pages/import-balances"
import { LeaveSettingsPage } from "@/pages/leave-settings"
import { NewProjectPage } from "@/pages/new-project"
import { NewLetterPage } from "@/pages/new-letter"
import { NewEmployeePage } from "@/pages/new-employee"
import {
  EnterCorrectionPage,
  RequestCorrectionPage,
} from "@/pages/request-correction"
import { EnterLeavePage, RequestLeavePage } from "@/pages/request-leave"
import { NotificationsPage } from "@/pages/notifications"
import { NotificationSettingsPage } from "@/pages/notification-settings"
import {
  CompanyNotificationsPage,
  NewsKindPage,
} from "@/pages/notification-setting-forms"
import { NoticePage } from "@/pages/notice"
import { NoticeFormPage } from "@/pages/notice-form"
import { NoticesPage } from "@/pages/notices"
import { OfficeRequestPage } from "@/pages/office-request"
import { GiveForRequestPage } from "@/pages/office-request-forms"
import { OfficeRequestsPage } from "@/pages/office-requests"
import { ApprovalPage } from "@/pages/approval"
import { OwnRequestPage } from "@/pages/own-request"
import { ApprovalsPage } from "@/pages/approvals"
import { ProjectPage } from "@/pages/project"
import { EditProjectPage, MoveProjectPage } from "@/pages/project-forms"
import { ProjectsPage } from "@/pages/projects"
import { TemplatePage } from "@/pages/template"
import {
  EditTemplatePage,
  NewTemplatePage,
  TemplateTaskPage,
} from "@/pages/template-forms"
import { TemplatesPage } from "@/pages/templates"
import { RequestsPage } from "@/pages/requests"
import { SettingsLayout, SettingsPage } from "@/components/settings-layout"
import { CompanyListsPage } from "@/pages/company-lists"
import { CustomFieldsPage } from "@/pages/custom-fields"
import { SetPasswordPage } from "@/pages/set-password"
import { SignInPage } from "@/pages/sign-in"
import { TaskDetailsPage } from "@/pages/task-details"
import {
  AssignTaskPage,
  EditTaskFormPage,
  NewTaskFormPage,
} from "@/pages/task-forms"
import { MyTasksPage } from "@/pages/my-tasks"
import { TeamTasksPage } from "@/pages/team-tasks"
import { UsagePage } from "@/pages/usage"
import { UserPage } from "@/pages/user"
import { UsersPage } from "@/pages/users"

/** A page or drawer, with room for what opens over it. */
const Page = ({ children }: { children: ReactNode }) => (
  <>
    {children}
    <Outlet />
  </>
)

export function App() {
  return (
    <TooltipProvider>
      <BrowserRouter>
        <PageRoutes>
          <Route path="/sign-in" element={<SignInPage />} />
          <Route path="/set-password" element={<SetPasswordPage />} />
          <Route element={<AppLayout />}>
            <Route
              path="/"
              element={
                <Page>
                  <HomePage />
                </Page>
              }
            >
              <Route path="home/:list" element={<HomeListPage />} />
            </Route>
            <Route
              path="/employees"
              element={
                <Page>
                  <EmployeesPage />
                </Page>
              }
            >
              <Route path="export" element={<ExportEmployeesPage />} />
            </Route>
            <Route path="/employees/new" element={<NewEmployeePage />} />
            <Route path="/employees/import" element={<ImportEmployeesPage />} />
            <Route
              path="/employees/:code"
              element={
                <Page>
                  <EmployeePage />
                </Page>
              }
            >
              <Route path="edit/:form" element={<EditRecordPage />} />
              <Route path="documents/:id" element={<DocumentPage />} />
            </Route>
            <Route
              path="/employees/:code/edit/background"
              element={<EditBackgroundPage />}
            />
            <Route
              path="/employees/:code/leave"
              element={
                <Page>
                  <EmployeeLeavePage />
                </Page>
              }
            >
              <Route path="new" element={<EnterLeavePage />} />
              <Route path="correct" element={<CorrectLeavePage />} />
            </Route>
            <Route
              path="/employees/:code/attendance"
              element={
                <Page>
                  <EmployeeAttendancePage />
                </Page>
              }
            >
              <Route path="change" element={<EnterCorrectionPage />} />
            </Route>
            <Route
              path="/employees/:code/letters/new"
              element={<NewLetterPage />}
            />
            <Route path="/letters/:id" element={<LetterPage />} />
            <Route
              path="/leave"
              element={
                <Page>
                  <LeavePage />
                </Page>
              }
            >
              <Route path="new" element={<RequestLeavePage />} />
            </Route>
            {/* It was a page of its own before. */}
            <Route
              path="/leave/holidays"
              element={<Navigate to="/leave?tab=holidays" replace />}
            />
            <Route
              path="/leave/holidays/import"
              element={<ImportHolidaysPage />}
            />
            <Route path="/leave/team" element={<TeamLeavePage />} />
            <Route path="/leave/team/import" element={<ImportBalancesPage />} />
            <Route
              path="/leave/team/calendar"
              element={<LeaveCalendarPage parent="leave" />}
            />
            <Route
              path="/memos"
              element={
                <Page>
                  <MemosPage />
                </Page>
              }
            >
              <Route path="start" element={<StartMemoPage />} />
            </Route>
            <Route path="/memos/new" element={<NewMemoPage />} />
            <Route path="/settings/memos/new" element={<NewMemoTemplatePage />}>
              <Route path="from-memo" element={<NewTemplateFromMemo />} />
            </Route>
            <Route
              path="/settings/memos/:id"
              element={<EditMemoTemplatePage />}
            />
            <Route
              path="/memos/:id/prepare"
              element={
                <Page>
                  <PrepareMemoPage />
                </Page>
              }
            >
              <Route path="publish" element={<PublishMemoPage />} />
            </Route>
            <Route
              path="/memos/:id"
              element={
                <Page>
                  <MemoPage />
                </Page>
              }
            >
              <Route path="sign" element={<SignMemoPage />} />
              <Route path="return" element={<ReturnMemoPage />} />
              <Route path="replace/:step" element={<ReplaceApproverPage />} />
              <Route path="copies" element={<MemoCopiesPage />} />
            </Route>
            <Route path="/notifications" element={<NotificationsPage />} />
            {/* The emails about tasks were a page of their own before. */}
            <Route
              path="/tasks/emails"
              element={<Navigate to="/tasks?notifications" replace />}
            />
            <Route path="/away" element={<LeaveCalendarPage parent="home" />} />
            <Route
              path="/attendance"
              element={
                <Page>
                  <AttendancePage />
                </Page>
              }
            >
              <Route path="change" element={<RequestCorrectionPage />} />
            </Route>
            <Route path="/attendance/team" element={<AttendanceTeamPage />} />
            <Route
              path="/attendance/team/import"
              element={
                <Page>
                  <ImportPunchesPage />
                </Page>
              }
            >
              <Route path="numbers/:number" element={<MatchNumberPage />} />
            </Route>
            <Route
              path="/attendance/team/correct"
              element={<CorrectTeamPage />}
            />
            <Route
              path="/attendance/team/report"
              element={<AttendanceReportPage />}
            />
            <Route
              path="/requests"
              element={
                <Page>
                  <RequestsPage />
                </Page>
              }
            >
              <Route
                path="office/:id"
                element={<OfficeRequestPage parent="/requests" />}
              />
              <Route path=":id" element={<OwnRequestPage />} />
            </Route>
            <Route
              path="/approvals"
              element={
                <Page>
                  <ApprovalsPage />
                </Page>
              }
            >
              <Route
                path="office/:id"
                element={<OfficeRequestPage parent="/approvals" />}
              />
              <Route path=":id" element={<ApprovalPage />} />
            </Route>
            <Route
              path="/office-requests"
              element={
                <Page>
                  <OfficeRequestsPage />
                </Page>
              }
            >
              <Route
                path=":id"
                element={<OfficeRequestPage parent="/office-requests" />}
              >
                <Route path="give" element={<GiveForRequestPage />} />
              </Route>
            </Route>
            <Route
              path="/tasks"
              element={
                <Page>
                  <MyTasksPage />
                </Page>
              }
            >
              <Route path="new" element={<NewTaskFormPage />} />
            </Route>
            <Route
              path="/tasks/team"
              element={
                <Page>
                  <TeamTasksPage />
                </Page>
              }
            >
              <Route path="new" element={<NewTaskFormPage />} />
            </Route>
            <Route
              path="/tasks/:id"
              element={
                <Page>
                  <TaskDetailsPage />
                </Page>
              }
            >
              <Route path="edit" element={<EditTaskFormPage />} />
              <Route path="assign" element={<AssignTaskPage />} />
            </Route>
            <Route
              path="/tasks/team/:id"
              element={
                <Page>
                  <TaskDetailsPage />
                </Page>
              }
            >
              <Route path="edit" element={<EditTaskFormPage />} />
              <Route path="assign" element={<AssignTaskPage />} />
            </Route>
            <Route
              path="/projects/:projectId/tasks/:id"
              element={
                <Page>
                  <TaskDetailsPage />
                </Page>
              }
            >
              <Route path="edit" element={<EditTaskFormPage />} />
              <Route path="assign" element={<AssignTaskPage />} />
            </Route>
            <Route
              path="/projects"
              element={
                <Page>
                  <ProjectsPage />
                </Page>
              }
            >
              <Route path="new" element={<NewProjectPage />} />
            </Route>
            <Route
              path="/projects/:projectId"
              element={
                <Page>
                  <ProjectPage />
                </Page>
              }
            >
              <Route path="edit" element={<EditProjectPage />} />
              <Route path="date" element={<MoveProjectPage />} />
              <Route path="tasks/new" element={<NewTaskFormPage />} />
            </Route>
            <Route
              path="/equipment"
              element={
                <Page>
                  <EquipmentListPage />
                </Page>
              }
            >
              <Route path="new" element={<EquipmentFormPage />} />
            </Route>
            <Route path="/equipment/import" element={<ImportEquipmentPage />} />
            <Route
              path="/equipment/:id"
              element={
                <Page>
                  <EquipmentPage />
                </Page>
              }
            >
              <Route path="edit" element={<EquipmentFormPage />} />
              <Route path="give" element={<GiveEquipmentPage />} />
              <Route path="return" element={<ReturnEquipmentPage />} />
              <Route path="repairs/new" element={<RepairPage />} />
              <Route path="repairs/:repairId" element={<RepairPage />} />
            </Route>
            <Route
              path="/notices"
              element={
                <Page>
                  <NoticesPage />
                </Page>
              }
            >
              <Route path="new" element={<NoticeFormPage />} />
              <Route path=":id" element={<NoticePage />}>
                <Route path="edit" element={<NoticeFormPage />} />
              </Route>
            </Route>
            <Route path="/settings" element={<SettingsPage />} />
            <Route element={<SettingsLayout />}>
              <Route path="/settings/lists" element={<CompanyListsPage />} />
              <Route
                path="/settings/fields"
                element={
                  <Page>
                    <CustomFieldsPage />
                  </Page>
                }
              >
                <Route path="new" element={<CustomFieldPage />} />
                <Route path=":id" element={<CustomFieldPage />} />
              </Route>
              <Route
                path="/users"
                element={
                  <Page>
                    <UsersPage />
                  </Page>
                }
              >
                <Route path=":id" element={<UserPage />} />
              </Route>
              <Route path="/activity" element={<ActivityPage />} />
              <Route path="/usage" element={<UsagePage />} />
              <Route
                path="/settings/notifications"
                element={
                  <Page>
                    <NotificationSettingsPage />
                  </Page>
                }
              >
                <Route path="company" element={<CompanyNotificationsPage />} />
                <Route path=":kind" element={<NewsKindPage />} />
              </Route>
              <Route
                path="/settings/leave"
                element={
                  <Page>
                    <LeaveSettingsPage />
                  </Page>
                }
              >
                <Route path="types/new" element={<LeaveTypePage />} />
                <Route path="types/:id" element={<LeaveTypePage />} />
                <Route path="holidays/new" element={<HolidayPage />} />
                <Route path="week" element={<WorkingWeekPage />} />
              </Route>
              <Route
                path="/settings/attendance"
                element={
                  <Page>
                    <AttendanceSettingsPage />
                  </Page>
                }
              >
                <Route path="office" element={<AttendanceOfficePage />} />
                <Route path="device" element={<DevicePage />} />
                <Route path="device/replace" element={<ReplaceDevicePage />} />
                <Route path="shifts/new" element={<NewShiftPage />} />
                <Route path="shifts/:id" element={<ShiftPage />}>
                  <Route path="edit" element={<EditShiftPage />} />
                  <Route path="times" element={<ShiftTimesPage />} />
                </Route>
              </Route>
              <Route path="/settings/memos" element={<MemoTemplatesPage />} />
              <Route
                path="/settings/templates"
                element={
                  <Page>
                    <TemplatesPage />
                  </Page>
                }
              >
                <Route path="new" element={<NewTemplatePage />} />
              </Route>
              <Route
                path="/settings/templates/:templateId"
                element={
                  <Page>
                    <TemplatePage />
                  </Page>
                }
              >
                <Route path="edit" element={<EditTemplatePage />} />
                <Route path="tasks/new" element={<TemplateTaskPage />} />
                <Route path="tasks/:taskId" element={<TemplateTaskPage />} />
              </Route>
              <Route
                path="/settings/letters"
                element={<LetterTemplatesPage />}
              />
            </Route>
            <Route
              path="/settings/letters/new"
              element={<LetterTemplatePage />}
            />
            <Route
              path="/settings/letters/:id"
              element={<LetterTemplatePage />}
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </PageRoutes>
      </BrowserRouter>
    </TooltipProvider>
  )
}

export default App
