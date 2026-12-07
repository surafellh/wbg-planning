"""Corporate functions: their OKR objectives (ERP OKR sections) aligned to all Group pillars through function goals, each
linked to the closest Group goal. An objective is named by (ERP OKR id, objective title). Goals with no objective are proposed
for pillars the function has nothing on yet. Prints the SQL (both Demo and Live)."""
F = {
 'Corporate Supply Chain': [
  ('I.2', 'Cut procurement cost through competitive sourcing', [(4390, 'Deliver 2% annual procurement cost savings'), (6013, 'Cost Optimization')]),
  ('II.2', 'Digitalize the supply chain end to end', [(4433, 'Digitalize Supply Chain')]),
  ('III.1', 'Shorten lead time and run procurement efficiently', [(4390, 'Develop strategic sourcing & reduce procurement lead time'), (6013, 'Procurement Efficiency'), (6013, 'Procurement Planning & Execution')]),
  ('III.3', 'Ensure governance and compliance in procurement', [(4433, 'Strengthen Governance & Compliance')]),
  ('IV.1', 'Supply business units reliably and on time', [(4390, 'Ensure reliable international supply & supplier performance'), (6013, 'Business Unit Support')]),
  ('V.1', 'Build supply chain capability', [(4433, 'Develop Supply Chain Capability'), (6013, 'Team Performance')]),
  ('VI.1', 'Build a strong, performing supplier base', [(4390, 'Strengthen supplier performance'), (6013, 'Supplier Management')]),
  ('VII.3', 'Keep procurement transparent and ethical', [(6013, 'Procurement Compliance')])],
 'Group Finance Function': [
  ('I.1', 'Keep Group liquidity and funding ready', [(5986, 'Ensure group liquidity & cash availability'), (5987, 'Optimize bank financing & facility utilization'), (5991, 'ELIMINATE FUNDING GAPS BETWEEN BU FINANCING COLLECTIONS AND THE IMPORT / LC PLAN'), (5375, 'Optimize Group Cash & Liquidity Management'), (5461, 'Optimize Group Cash & Liquidity Management')]),
  ('I.2', 'Allocate capital and own funds for the best return', [(5985, 'Optimize Group Capital Structure & Cost of Funds'), (5989, 'Maximize Return on Own-Source Funds,'), (5994, 'IMPROVE FORECAST ACCURACY'), (5377, 'Strengthen CAPEX & Investment Performance Management'), (5463, 'Strengthen CAPEX & Investment Performance Management')]),
  ('II.2', 'Automate FP&A data and reporting', [(5378, 'Improve FP&A Data, Automation & Process Efficiency'), (5464, 'Improve FP&A Data, Automation & Process Efficiency')]),
  ('III.1', 'Run treasury, LC and FX operations efficiently', [(5988, 'Improve LC & foreign currency management for imports'), (5375, 'Improve Treasury Operations & Controls'), (5461, 'Improve Treasury Operations & Controls')]),
  ('III.3', 'Standardize Group planning, budgeting and variance analysis', [(5992, 'INSTITUTIONALIZE THE GROUP ANNUAL PLANNING & BUDGETING CYCLE'), (5993, 'DELIVER TIMELY BUDGET VS. ACTUAL PERFORMANCE ANALYSIS'), (5377, 'Improve Budgeting, Forecasting & Financial Planning'), (5463, 'Improve Budgeting, Forecasting & Financial Planning')]),
  ('IV.1', 'Give management and business units timely decision support', [(5377, 'Strengthen Management Reporting & Decision Support'), (5463, 'Strengthen Management Reporting & Decision Support'), (5376, 'Strengthen Treasury Reporting & Decision Support'), (5462, 'Strengthen Treasury Reporting & Decision Support')]),
  ('V.1', 'Build finance team capability', []),
  ('VI.4', 'Lower the cost of funds through strong banking partnerships', [(5990, 'Reduce Cost of Funds & Bank Charges'), (5376, 'Strengthen Funding & Banking Management'), (5462, 'Strengthen Funding & Banking Management')]),
  ('VII.1', 'Protect financial resilience and profitability', [(5375, 'Strengthen Financial Risk Management'), (5461, 'Strengthen Financial Risk Management'), (5378, 'Improve Profitability & Cost Management'), (5464, 'Improve Profitability & Cost Management')])],
 'Group IA & BA': [
  ('I.2', 'Assure controls over capital and investment', []),
  ('II.2', 'Use data analytics in audit', []),
  ('III.1', 'Plan and mobilize audit work on time', [(4509, 'Annual IA&BA Planning & Mobilization')]),
  ('III.3', 'Standardize audit methodology and quality', [(4506, 'Maintain quality, capability and standardized methodology')]),
  ('IV.4', 'Assure customer-facing processes', []),
  ('V.2', 'Evaluate audit performance and plan ahead', [(4506, 'Evaluate performance and sustain forward planning')]),
  ('VI.4', 'Strengthen governance through external audit readiness', [(4508, 'External Audit Readiness Assessment')]),
  ('VII.3', 'Strengthen governance reporting to management and board', [(4508, 'Strengthen management reporting and governance communication')])],
 'Group Marketing Function': [
  ('I.2', 'Identify new business opportunities for investment', [(5995, 'Identify business opportunities through external engagement and networking')]),
  ('II.2', 'Run marketing on ERP/CRM data', [(4620, 'Build ERP/CRM-Integrated Marketing Data & Reporting'), (4620, 'Strengthen Quality Excellence & Standardization')]),
  ('III.1', 'Harmonize business-unit marketing plans', [(4618, 'Implement a harmonized annual marketing business plan for each business unit.'), (4618, 'Improve Efficiency, Quality & Throughput Across All Operations'), (5996, 'Implement a harmonized annual marketing business plan for each business unit'), (6011, 'Implement a harmonized annual marketing business plan for each business unit.')]),
  ('IV.2', 'Grow business through marketing', [(5996, 'Drive profitable business growth through marketing'), (6011, 'Drive profitable business growth through marketing')]),
  ('IV.3', 'Commercialize new products and services', [(4619, 'Commercialization/business cases; achieve 90% success rate for prioritized launches'), (4619, 'Establish High-Value Partnerships for Growth, Innovation & Market Access')]),
  ('IV.4', 'Build a trusted corporate brand', [(4617, 'Build a strong and consistent corporate brand'), (4617, 'Build Customer Trust, Transparency & Community Impact'), (5996, 'Build a strong and consistent corporate brand'), (6011, 'Build a strong and consistent corporate brand')]),
  ('V.1', 'Build a capable, standardized marketing team', [(4603, 'Build a high-performing and standardized marketing organization'), (5995, 'Build a high-performing and standardized marketing organization'), (5996, 'Build a high-performing and standardized marketing organization'), (6011, 'Build a high-performing and standardized marketing organization')]),
  ('V.2', 'Strengthen internal communication and coordination', [(5995, 'Strengthen internal communication and cross-functional coordination')]),
  ('VI.1', 'Strengthen stakeholder engagement and partnerships', [(5995, 'Strengthen stakeholder engagement and strategic partnerships'), (5995, 'Improve stakeholder relationship monitoring and follow-up')]),
  ('VII.2', 'Manage stakeholder and community relations', [(5995, 'Establish a comprehensive stakeholder mapping and management framework')])],
 'Group Research & Development': [
  ('I.2', 'Enable investment decisions with technical feasibility', [(5071, 'TECHNICAL FEASIBILITY & INVESTMENT DECISION ENABLEMENT'), (5071, 'TECHNICAL FEASIBILITY')]),
  ('II.1', 'Set R&D strategy and develop innovative solutions', [(4442, 'R&D Strategy Review and Approval'), (6159, 'Strengthen Innovation Solution Development'), (4494, 'Strengthen Innovative Solutions Development')]),
  ('II.4', 'Run a gated, disciplined R&D project process', [(4442, 'Project Gate Preparation and Implementation')]),
  ('III.1', 'Review, approve and monitor R&D projects', [(4442, 'Project review , Approval and Monitoring')]),
  ('III.2', 'Deliver engineering projects to technical excellence', [(4443, 'ENGINEERING PROJECT DELIVERY & TECHNICAL EXCELLENCE'), (4443, 'ENGINEERING DELIVERY')]),
  ('IV.3', 'Validate educational products with users', [(5965, 'Educational Digital Equipment Supply and Product Validation')]),
  ('V.1', 'Build R&D technical capacity', [(4442, 'Capacity Building'), (5327, 'Talent development and Technical Capability Building')]),
  ('V.2', 'Restructure R&D and build its systems', [(4442, 'Group Research and Development Restructuring'), (5465, 'Institutional System Building')]),
  ('VI.1', 'Partner with universities and technology partners', []),
  ('VII.4', 'Develop solar and clean-energy solutions', [(5780, 'Solar-Powered Solution Design')])],
 'Group Strategy Office': [
  ('I.2', 'Manage the Group project and risk portfolio', [(4430, "Manage the Group's project and risk portfolio")]),
  ('II.4', 'Run a disciplined innovation pipeline', []),
  ('III.1', 'Plan and coordinate the Group AOP', [(4404, 'Ensure Effective Group AOP Planning, Alignment, Coordination, and Reporting'), (4468, 'Ensure effective and timely preparation of the Annual Operating Plan (AOP)')]),
  ('III.3', 'Monitor, report and evaluate performance', [(4468, 'Strengthen periodic performance monitoring, reporting, and evaluation'), (4615, 'Strengthen strategy execution monitoring and accountability'), (4626, 'Strengthen strategy execution monitoring and accountability')]),
  ('IV.1', 'Track competitors for the business units', [(4626, 'conduct competitor analysis semi-annually for prioritized BUs')]),
  ('IV.2', 'Expand markets to East Africa', [(4430, 'Expand Marekets to East Africa')]),
  ('V.1', 'Build strategy and planning capability', [(4626, 'Professional Capability development')]),
  ('V.2', 'Drive corrective action and accountability', [(4404, 'Drive Effective Corrective Action and Performance Improvement Across Units'), (4468, 'Drive timely corrective actions and continuous performance improvement')]),
  ('VI.3', 'Cascade one strategy across all units', [(4615, 'Ensure effective cascading and alignment of the business group strategy'), (4626, 'Ensure effective cascading and alignment of the business group strategy')]),
  ('VII.1', 'Keep the Group strategy current', [(4430, 'Refine the Strategy and Update the Document to Reflect Key Changes'), (4615, 'Conduct regular strategy reviews and facilitate timely strategic adjustments'), (4626, 'Conduct regular strategy reviews and facilitate timely strategic adjustments')])],
 'Group Technology Office': [
  ('I.2', 'Realize value from technology investment', [(4510, 'Drive Value Realization & Tech-Enabled Growth')]),
  ('II.2', 'Drive digital transformation, AI and platforms', [(4515, 'Drive Enterprise Digital Transformation, AI & Platform Innovation')]),
  ('III.2', 'Keep architecture secure and platforms reliable', [(4516, 'Strengthen Enterprise Architecture, Cybersecurity & Platform Reliability')]),
  ('IV.2', 'Open digital channels for customers', []),
  ('V.1', 'Build technology governance, data and people capability', [(4517, 'Build Technology Governance, Data Capability & Human Capital')]),
  ('VI.1', 'Build technology partnerships', []),
  ('VII.4', 'Secure and energy-efficient IT', [])],
 'HR and General Service': [
  ('I.2', 'Use assets and resources efficiently', [(5425, 'Maximize Asset Performance and Resource Efficiency'), (4688, 'Maximize Asset Performance and Resource Efficiency')]),
  ('II.2', 'Digitize HR and administration', [(4487, 'Digital HR and Administration')]),
  ('III.1', 'Run the fleet efficiently', [(4490, 'Enhance Fleet Management Operation')]),
  ('III.2', 'Maintain safe, reliable facilities', [(4489, 'Enhance Facility Management Operation')]),
  ('IV.1', 'Deliver available fleet and facility services to units', [(4688, 'Deliver High-Availability Fleet and Facility Services')]),
  ('V.1', 'Attract and develop talent', [(4485, 'Strategic Talent Management (Acquisition & Development)'), (4439, 'Build Continuous Learning & Innovation Workforce Mindset')]),
  ('V.2', 'Plan the workforce and manage performance', [(4486, 'Strategic HR Planning & Performance Management')]),
  ('V.3', 'Build an engaged, healthy workforce', [(4488, 'Employee Engagement & Wellbeing')]),
  ('VI.1', 'Partner with universities and training providers', []),
  ('VII.2', 'Achieve zero-harm safety and compliance', [(4685, 'Achieve Zero-Harm Safety, Strict Compliance, and Partner Accountability')])],
 'PMO': [
  ('I.2', 'Protect schedule, cost and capital efficiency', [(4669, 'Protect schedule, cost and capital efficiency')]),
  ('II.2', 'Deliver the digital, ERP, BPM and OD portfolio', [(4675, 'Deliver the digital, ERP, BPM and OD portfolio'), (4676, 'Integrate enterprise data and executive dashboards')]),
  ('III.3', 'Assure solution quality and readiness', [(4675, 'Drive solution quality, security and operational readiness')]),
  ('IV.1', 'Achieve adoption and business value for users', [(4675, 'Achieve adoption, reliability and measurable business value')]),
  ('V.1', 'Build a capable, digital PMO', [(4670, 'Build a capable, digital and continuously improving PMO'), (4676, 'Build sustainable digital delivery capability and knowledge transfer')]),
  ('V.2', 'Secure portfolio knowledge and succession', [(4670, 'Institutionalize portfolio knowledge, succession and organizational resilience')]),
  ('VI.4', 'Govern risk, stakeholders, change and vendors', [(4670, 'Lead risk, stakeholder and change governance'), (4676, 'Strengthen digital governance and vendor performance')]),
  ('VII.1', 'Deliver the portfolio and realize enterprise value', [(4669, 'Deliver the strategic portfolio and realize enterprise value')])],
}
import re
def key(okr, t):  # must match public.objective_key()
    t = re.sub(r'\s+', ' ', t.strip().strip('" ').strip()).lower()
    return f'{okr}|{t[:40]}'
q = lambda s: "'" + s.replace("'", "''") + "'"
rows = []
for u, goals in F.items():
    for i, (code, name, objs) in enumerate(goals):
        keys = '{' + ','.join('"' + key(o, t).replace('"', '\\"') + '"' for o, t in objs) + '}'
        why = 'Objectives: ' + '; '.join(t for _, t in objs) if objs else 'Proposed: no objective on this pillar yet'
        rows.append(f"({q(u)},{q(code)},{q(name)},{q(keys)},{q(why)},{i})")
print(',\n'.join(rows))
