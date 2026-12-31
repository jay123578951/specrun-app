import type { OpenSpecGateway } from './types'
import { cancelAiToolLogin, checkAiTools, getSelectedAiTool, loginAiTool, selectAiTool } from './desktop/ai-tools'
import { checkAppUpdate, installAppUpdate, restartApp } from './desktop/app-update'
import { getArchivedDetail, listArchived } from './desktop/archived'
import { askQuestion, listProjectIntros, readAskSource, saveProjectIntro, writeProjectIntro } from './desktop/ask'
import { deleteAskRecord, listAskRecords, saveAskRecord } from './desktop/ask-records'
import { applyOverride, checkCliUpdate, cliSettings, redetect } from './desktop/cli'
import { draftCommitMessage } from './desktop/commit-draft'
import { diagnostics } from './desktop/diagnostics'
import { pickFolder } from './desktop/folder-picker'
import { commitFiles, fetchRemotes, getGitCommit, getGitHistory, getGitState, getUncommittedChanges, mergeBranch, previewMerge, pushBranch } from './desktop/git'
import { openUrl, revealPath } from './desktop/opener'
import { parkChange, unparkChange } from './desktop/park'
import { getParkedDetail, listParked } from './desktop/parked'
import { addProject, listProjects, removeProject, reorderProjects, switchProject } from './desktop/projects'
import { getChangeDetail, getSpecContent, listChanges, listSpecs } from './desktop/reads'
import { listRoadmap } from './desktop/roadmap'
import { toggleTask } from './desktop/tasks'
import { listTerminals, openInTerminal, selectTerminal } from './desktop/terminals'
import { subscribeToChanges, subscribeToGitChanges } from './desktop/watch'
import { listWorkflowFiles, updateWorkflowFiles } from './desktop/workflow-files'

/**
 * 桌面形態的 gateway。設定、CLI 解析、環境診斷、change 與 spec 的讀取、檔案變動通知、
 * 檔案操作面（勾選寫入、park／unpark、parked 與 archived 的清單與詳情）、加入專案的
 * 原生資料夾選擇，以及開啟檔案所在位置與開啟外部網址，全數由這個行程自己持有，不經
 * 本地 API server——至此不再展開 web 形態的實作，介面上的每一個方法都指到桌面自己的
 * 模組。桌面開發通路仍併跑本地 API server，但那一份只服務在瀏覽器中執行的那一份，
 * 桌面形態本身不依賴它是否在跑。
 */
export const desktopGateway: OpenSpecGateway = {
  listProjects,
  addProject,
  removeProject,
  switchProject,
  reorderProjects,

  listChanges,
  getChangeDetail,
  listSpecs,
  getSpecContent,

  toggleTask,

  listParked,
  parkChange,
  unparkChange,
  getParkedDetail,

  listArchived,
  getArchivedDetail,

  listRoadmap,

  pickFolder,

  getCliSettings: cliSettings,
  applyCliPath: applyOverride,
  redetectCli: redetect,

  getDiagnostics: diagnostics,

  subscribeToChanges,
  subscribeToGitChanges,

  revealPath,
  openUrl,

  checkCliUpdate,

  listWorkflowFiles,
  updateWorkflowFiles,

  getGitState,
  previewMerge,
  mergeBranch,
  pushBranch,
  getGitHistory,
  getGitCommit,
  fetchRemotes,
  getUncommittedChanges,
  commitFiles,
  draftCommitMessage,

  checkAiTools,
  getSelectedAiTool,
  selectAiTool,
  loginAiTool,
  cancelAiToolLogin,

  listTerminals,
  selectTerminal,
  openInTerminal,

  askQuestion,
  listAskRecords,
  saveAskRecord,
  deleteAskRecord,
  readAskSource,
  listProjectIntros,
  saveProjectIntro,
  writeProjectIntro,

  checkAppUpdate,
  installAppUpdate,
  restartApp,
}
