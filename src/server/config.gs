/**
 * config.gs — constants shared by the whole server. Loaded first.
 * Everything here is a plain var or function declaration so file order does not matter at run time.
 */

// Edit this line before running runSetup() once from the Apps Script editor.
// Comma separated rolls (or full emails for people without a roll, e.g. faculty).
var ADMIN_ROLLS_AT_SETUP = 'b24ee1001';

/** The PR Hub tabs and their columns. Row 1 of each tab holds these names. */
var SCHEMA = {
  Users: ['roll', 'name', 'email', 'phone', 'aliases', 'role', 'ah_roll', 'status', 'approved_by', 'expected_volunteers', 'created_at'],
  RoleExceptions: ['roll', 'role', 'granted_by', 'reason', 'created_at'],
  Sheets: ['copy_id', 'name', 'section', 'original_url', 'copy_url', 'added_by', 'added_at', 'status', 'backup_url', 'last_backup_at'],
  Colleges: ['college_id', 'tab_gid', 'copy_id', 'college_name', 'header_row', 'column_map', 'status', 'last_sync_at', 'leads'],
  Assignments: ['assignment_id', 'college_id', 'from_seq', 'to_seq', 'count', 'assigner_roll', 'assignee_roll', 'level', 'created_at', 'undone_at'],
  Log: ['ts', 'actor_roll', 'action', 'college_id', 'lead_id', 'field', 'old', 'new', 'source', 'assignment_id'],
  Leave: ['leave_id', 'roll', 'start_date', 'end_date', 'title', 'description', 'created_by', 'created_at', 'cancelled_at'],
  Reports: ['date', 'ah_roll', 'finalized_at', 'college', 'volunteer_count', 'total', 'red', 'blue', 'green', 'yellow', 'conversion', 'text'],
  Tasks: ['task_id', 'task', 'deadline', 'responsible', 'status', 'remarks', 'created_by'],
  Settings: ['key', 'value'],
  Priorities: ['priority_id', 'kind', 'rank', 'college_id', 'set_by', 'set_at', 'cleared_at']
};

var DEFAULT_SETTINGS = {
  cutover_month: '7',
  time_zone: 'Asia/Kolkata',
  polling_seconds_ah: '15',
  polling_seconds_volunteer: '30',
  admin_rolls: '',
  backups_kept: '7',
  allowed_domains: 'iitj.ac.in',
  error_email: '',
  master_sheet_id: '',
  daily_data_sheet_id: '',
  copies_folder_id: '',
  backups_folder_id: '',
  test_mode: 'off',
  favicon_url: '',
  oauth_client_id: '',
  site_url: ''
};

/** Hidden columns added to the right of every lead tab in a working copy. */
var LEAD_HIDDEN_HEADERS = ['Lead ID', 'Seq', 'AH roll', 'Volunteer roll', 'Updated at', 'Follow-up'];
var HIDDEN_KEYS = ['_leadId', '_seq', '_ah', '_vol', '_upd', '_follow'];

var CACHE_TTL_LEADS = 20; // seconds
var LOCK_WAIT_MS = 20000;

/** Throw an error the page can show. */
function fail_(code, message) {
  throw { appError: true, code: code, message: message };
}

/** Test hook: tests set TEST_NOW to a fixed ISO time. Never set in production. */
var TEST_NOW = '';
function now_() { return TEST_NOW ? new Date(TEST_NOW) : new Date(); }
function nowIso_() { return now_().toISOString(); }
function today_() { return istDay(now_()); }
function uid_(prefix) { return prefix + Utilities.getUuid().replace(/-/g, '').slice(0, 10); }
