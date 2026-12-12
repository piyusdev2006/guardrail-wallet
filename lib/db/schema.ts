/**
 * Production database schema for Guardrail Wallet.
 * Run: npm run migrate
 */

export const SCHEMA_SQL = `
-- Users table - multi-tenancy support
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  name VARCHAR(255),
  image TEXT,
  email_verified TIMESTAMP,
  created_at TIMESTAMP DEFAULT NOW(),
  stripe_customer_id VARCHAR(255),
  subscription_status VARCHAR(50) DEFAULT 'free'
);

-- Agents table - each user can have multiple agents
CREATE TABLE IF NOT EXISTS agents (
  id VARCHAR(50) PRIMARY KEY,
  user_id UUID REFERENCES users(id) NOT NULL,
  name VARCHAR(255) NOT NULL,
  kind VARCHAR(50) DEFAULT 'support',
  model VARCHAR(100) DEFAULT 'gpt-4o',
  policy_text TEXT NOT NULL,
  status VARCHAR(20) DEFAULT 'active',
  rail VARCHAR(30) DEFAULT 'issuing',
  created_at TIMESTAMP DEFAULT NOW()
);

-- Spend events table - audit trail
CREATE TABLE IF NOT EXISTS spend_events (
  id VARCHAR(50) PRIMARY KEY,
  agent_id VARCHAR(50) NOT NULL,
  amount_minor INTEGER NOT NULL,
  currency VARCHAR(10) DEFAULT 'usd',
  merchant VARCHAR(255) NOT NULL,
  status VARCHAR(30) NOT NULL,
  decision VARCHAR(20) NOT NULL,
  codes JSONB DEFAULT '[]',
  created_at TIMESTAMP DEFAULT NOW()
);

-- API keys table - programmatic access
CREATE TABLE IF NOT EXISTS api_keys (
  id VARCHAR(50) PRIMARY KEY,
  user_id UUID REFERENCES users(id) NOT NULL,
  name VARCHAR(255) NOT NULL,
  key_hash VARCHAR(255) NOT NULL,
  last4 VARCHAR(4) NOT NULL,
  created_at TIMESTAMP DEFAULT NOW()
);

-- Approvals table - human-in-the-loop
CREATE TABLE IF NOT EXISTS approvals (
  id VARCHAR(50) PRIMARY KEY,
  agent_id VARCHAR(50) NOT NULL,
  intent JSONB NOT NULL,
  decision_codes JSONB DEFAULT '[]',
  channel VARCHAR(20) DEFAULT 'dashboard',
  status VARCHAR(20) DEFAULT 'open',
  requested_at TIMESTAMP DEFAULT NOW(),
  resolved_at TIMESTAMP,
  resolved_by VARCHAR(255),
  note TEXT
);

-- SPT records table - shared payment tokens
CREATE TABLE IF NOT EXISTS spt_records (
  id VARCHAR(50) PRIMARY KEY,
  agent_id VARCHAR(50) NOT NULL,
  stripe_token_id VARCHAR(255) NOT NULL,
  mode VARCHAR(20) DEFAULT 'simulated',
  amount_minor INTEGER NOT NULL,
  merchant VARCHAR(255) NOT NULL,
  merchant_domain VARCHAR(255),
  max_amount_minor INTEGER NOT NULL,
  currency VARCHAR(10) DEFAULT 'usd',
  expires_at TIMESTAMP NOT NULL,
  status VARCHAR(20) DEFAULT 'issued',
  payment_intent_id VARCHAR(255),
  created_at TIMESTAMP DEFAULT NOW()
);

-- Escrow records table - verify-before-capture
CREATE TABLE IF NOT EXISTS escrow_records (
  id VARCHAR(50) PRIMARY KEY,
  agent_id VARCHAR(50) NOT NULL,
  task TEXT NOT NULL,
  amount_minor INTEGER NOT NULL,
  merchant VARCHAR(255) NOT NULL,
  payment_intent_id VARCHAR(255) NOT NULL,
  mode VARCHAR(20) DEFAULT 'simulated',
  status VARCHAR(20) DEFAULT 'authorized',
  tests_passed BOOLEAN,
  created_at TIMESTAMP DEFAULT NOW(),
  resolved_at TIMESTAMP
);

-- Audit entries table
CREATE TABLE IF NOT EXISTS audit_entries (
  id VARCHAR(50) PRIMARY KEY,
  at TIMESTAMP DEFAULT NOW(),
  actor VARCHAR(255) NOT NULL,
  action VARCHAR(100) NOT NULL,
  subject VARCHAR(255) NOT NULL,
  detail JSONB DEFAULT '{}'
);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_agents_user_id ON agents(user_id);
CREATE INDEX IF NOT EXISTS idx_spend_events_agent_id ON spend_events(agent_id);
CREATE INDEX IF NOT EXISTS idx_spend_events_created_at ON spend_events(created_at);
CREATE INDEX IF NOT EXISTS idx_approvals_agent_id ON approvals(agent_id);
CREATE INDEX IF NOT EXISTS idx_approvals_status ON approvals(status);
CREATE INDEX IF NOT EXISTS idx_spt_records_agent_id ON spt_records(agent_id);
CREATE INDEX IF NOT EXISTS idx_escrow_records_agent_id ON escrow_records(agent_id);
CREATE INDEX IF NOT EXISTS idx_api_keys_user_id ON api_keys(user_id);
CREATE INDEX IF NOT EXISTS idx_audit_entries_created_at ON audit_entries(at);
`;
